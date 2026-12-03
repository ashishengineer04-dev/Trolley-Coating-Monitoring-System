import postgres from "postgres";

// 🔴 CHANGE HERE: DATABASE_URL is set in .env.local from your Neon project.
const sql = postgres(process.env.DATABASE_URL || "", { ssl: "require", max: 5, idle_timeout: 20, connect_timeout: 15 });
let ready: Promise<void> | null = null;

export async function db() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is missing. Set it in .env.local.");
  if (!ready) ready = (async () => {
    await sql`CREATE TABLE IF NOT EXISTS app_users (
      id BIGSERIAL PRIMARY KEY, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin','user')), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`;
    await sql`CREATE TABLE IF NOT EXISTS trolleys (
      id BIGSERIAL PRIMARY KEY, trolley_no TEXT NOT NULL, paint_type CHAR(1) NOT NULL CHECK (paint_type IN ('G','M')),
      entered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), moved_at TIMESTAMPTZ NULL,
      entered_by BIGINT REFERENCES app_users(id) ON DELETE SET NULL, moved_by BIGINT REFERENCES app_users(id) ON DELETE SET NULL
    )`;
    // Keep trolley numbers unique only while records remain in the cooling report.
    // This removes the earlier table-wide UNIQUE constraint for existing databases.
    await sql`ALTER TABLE trolleys DROP CONSTRAINT IF EXISTS trolleys_trolley_no_key`;
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS trolleys_active_trolley_no_uidx ON trolleys(trolley_no) WHERE moved_at IS NULL`;
    await sql`CREATE INDEX IF NOT EXISTS trolleys_entered_at_idx ON trolleys(entered_at DESC)`;
    await sql`CREATE TABLE IF NOT EXISTS deleted_trolleys (
      id BIGSERIAL PRIMARY KEY, original_trolley_id BIGINT NOT NULL, trolley_no TEXT NOT NULL,
      paint_type CHAR(1) NOT NULL CHECK (paint_type IN ('G','M')), entered_at TIMESTAMPTZ NOT NULL,
      moved_at TIMESTAMPTZ NULL, deleted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      deleted_by BIGINT REFERENCES app_users(id) ON DELETE SET NULL
    )`;
    await sql`CREATE INDEX IF NOT EXISTS deleted_trolleys_deleted_at_idx ON deleted_trolleys(deleted_at DESC)`;
    // Additive coating records: one tracker record per moved trolley cycle.
    await sql`CREATE TABLE IF NOT EXISTS coating_batches (
      id BIGSERIAL PRIMARY KEY,
      moved_trolley_id BIGINT NOT NULL UNIQUE REFERENCES trolleys(id) ON DELETE RESTRICT,
      material TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      required_coats SMALLINT NOT NULL CHECK (required_coats BETWEEN 1 AND 4),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_by BIGINT REFERENCES app_users(id) ON DELETE SET NULL
    )`;
    await sql`CREATE TABLE IF NOT EXISTS coating_events (
      id BIGSERIAL PRIMARY KEY,
      batch_id BIGINT NOT NULL REFERENCES coating_batches(id) ON DELETE CASCADE,
      coat_number SMALLINT NOT NULL CHECK (coat_number BETWEEN 1 AND 4),
      attempt_number SMALLINT NOT NULL CHECK (attempt_number > 0),
      notes TEXT NOT NULL DEFAULT '',
      recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      recorded_by BIGINT REFERENCES app_users(id) ON DELETE SET NULL,
      UNIQUE(batch_id, coat_number, attempt_number)
    )`;
    await sql.unsafe(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conrelid='coating_batches'::regclass
            AND conname='coating_batches_required_coats_check'
            AND pg_get_constraintdef(oid) LIKE '%1%'
            AND pg_get_constraintdef(oid) LIKE '%4%'
        ) THEN
          EXECUTE 'ALTER TABLE coating_batches DROP CONSTRAINT IF EXISTS coating_batches_required_coats_check';
          EXECUTE 'ALTER TABLE coating_batches ADD CONSTRAINT coating_batches_required_coats_check CHECK (required_coats BETWEEN 1 AND 4)';
        END IF;
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conrelid='coating_events'::regclass
            AND conname='coating_events_coat_number_check'
            AND pg_get_constraintdef(oid) LIKE '%4%'
        ) THEN
          EXECUTE 'ALTER TABLE coating_events DROP CONSTRAINT IF EXISTS coating_events_coat_number_check';
          EXECUTE 'ALTER TABLE coating_events ADD CONSTRAINT coating_events_coat_number_check CHECK (coat_number BETWEEN 1 AND 4)';
        END IF;
      END $$;
    `);
    await sql`CREATE TABLE IF NOT EXISTS coating_report (
      id BIGSERIAL PRIMARY KEY,
      batch_id BIGINT NOT NULL UNIQUE REFERENCES coating_batches(id) ON DELETE RESTRICT,
      moved_trolley_id BIGINT NOT NULL,
      trolley_no TEXT NOT NULL,
      paint_type CHAR(1) NOT NULL CHECK (paint_type IN ('G','M')),
      material TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      required_coats SMALLINT NOT NULL CHECK (required_coats BETWEEN 1 AND 4),
      completed_coats SMALLINT NOT NULL,
      total_applications INTEGER NOT NULL,
      moved_at TIMESTAMPTZ NOT NULL,
      batch_created_at TIMESTAMPTZ NOT NULL,
      completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      completed_by BIGINT REFERENCES app_users(id) ON DELETE SET NULL
    )`;
    await sql`ALTER TABLE coating_batches ADD COLUMN IF NOT EXISTS required_top_coats SMALLINT NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE coating_events ADD COLUMN IF NOT EXISTS coat_type TEXT NOT NULL DEFAULT 'base'`;
    // 🔴 CHANGE HERE: coat type must be part of the event key so Coat 1 and Top Coat 1 can both be recorded.
    await sql`ALTER TABLE coating_events DROP CONSTRAINT IF EXISTS coating_events_batch_id_coat_number_attempt_number_key`;
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS coating_events_batch_stage_attempt_uidx ON coating_events(batch_id, coat_type, coat_number, attempt_number)`;
    await sql`ALTER TABLE coating_report ADD COLUMN IF NOT EXISTS required_top_coats SMALLINT NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE coating_report ADD COLUMN IF NOT EXISTS applied_top_coats SMALLINT NOT NULL DEFAULT 0`;
    // Backfill only batches that have completed both base and top coats.
    await sql`
      INSERT INTO coating_report(
        batch_id,moved_trolley_id,trolley_no,paint_type,material,quantity,required_coats,required_top_coats,
        completed_coats,applied_top_coats,total_applications,moved_at,batch_created_at,completed_at,completed_by
      )
      SELECT b.id,b.moved_trolley_id,t.trolley_no,t.paint_type,b.material,b.quantity,b.required_coats,b.required_top_coats,
        COUNT(DISTINCT e.coat_number) FILTER (WHERE e.coat_type='base')::smallint,
        COUNT(DISTINCT e.coat_number) FILTER (WHERE e.coat_type='top')::smallint,
        COUNT(e.id)::int,t.moved_at,b.created_at,MAX(e.recorded_at),
        (SELECT latest.recorded_by FROM coating_events latest WHERE latest.batch_id=b.id ORDER BY latest.recorded_at DESC,latest.id DESC LIMIT 1)
      FROM coating_batches b
      JOIN trolleys t ON t.id=b.moved_trolley_id
      LEFT JOIN coating_events e ON e.batch_id=b.id
      WHERE NOT EXISTS (SELECT 1 FROM coating_report r WHERE r.batch_id=b.id)
      GROUP BY b.id,t.id
      HAVING COUNT(DISTINCT e.coat_number) FILTER (WHERE e.coat_type='base') >= b.required_coats
         AND COUNT(DISTINCT e.coat_number) FILTER (WHERE e.coat_type='top') >= b.required_top_coats
      ON CONFLICT (batch_id) DO NOTHING
    `;
    await sql`CREATE INDEX IF NOT EXISTS coating_report_completed_at_idx ON coating_report(completed_at DESC)`;
    await sql`CREATE INDEX IF NOT EXISTS coating_batches_created_at_idx ON coating_batches(created_at DESC)`;
    await sql`CREATE INDEX IF NOT EXISTS coating_events_batch_idx ON coating_events(batch_id, coat_number, attempt_number)`;
  })();
  await ready;
  return sql;
}

export type AppUser = { id: number; username: string; role: "admin" | "user" };
