import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!await currentUser()) return Response.json({ error: "Sign in required." }, { status: 401 });
  try {
    const sql = await db();
    const [batches, availableMoves, completedRows] = await Promise.all([
      sql`
        SELECT b.id,b.material,b.quantity,b.required_coats,b.required_top_coats,b.created_at,
          t.id AS moved_trolley_id,t.trolley_no,t.paint_type,t.moved_at,
          COALESCE((SELECT COUNT(DISTINCT e.coat_number)::int FROM coating_events e WHERE e.batch_id=b.id AND e.coat_type='base'),0) AS completed_coats,
          COALESCE((SELECT COUNT(DISTINCT e.coat_number)::int FROM coating_events e WHERE e.batch_id=b.id AND e.coat_type='top'),0) AS completed_top_coats,
          COALESCE((SELECT COUNT(*)::int FROM coating_events e WHERE e.batch_id=b.id),0) AS total_applications,
          COALESCE((SELECT json_agg(json_build_object(
            'id',e.id,'coat_type',e.coat_type,'coat_number',e.coat_number,'attempt_number',e.attempt_number,
            'notes',e.notes,'recorded_at',e.recorded_at,'recorded_by',u.username
          ) ORDER BY e.coat_type,e.coat_number,e.attempt_number)
          FROM coating_events e LEFT JOIN app_users u ON u.id=e.recorded_by WHERE e.batch_id=b.id),'[]'::json) AS applications
        FROM coating_batches b JOIN trolleys t ON t.id=b.moved_trolley_id
        WHERE NOT EXISTS (SELECT 1 FROM coating_report r WHERE r.batch_id=b.id)
        ORDER BY b.created_at DESC
      `,
      sql`
        SELECT t.id AS moved_trolley_id,t.trolley_no,t.paint_type,t.moved_at
        FROM trolleys t WHERE t.moved_at IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM coating_batches b WHERE b.moved_trolley_id=t.id)
        ORDER BY t.moved_at DESC
      `,
      sql`SELECT COUNT(*)::int AS total FROM coating_report`
    ]);
    return Response.json({ batches, availableMoves, completedCount: completedRows[0].total });
  } catch (error) {
    console.error("Coating tracker load error", error);
    return Response.json({ error: "Could not load coating records." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  try {
    const body = await request.json();
    const movedTrolleyId = Number(body.movedTrolleyId);
    const material = String(body.material || "").trim();
    const quantity = Number(body.quantity);
    const requiredCoats = Number(body.requiredCoats);
    const requiredTopCoats = Number(body.requiredTopCoats ?? 0);
    if (!Number.isSafeInteger(movedTrolleyId) || movedTrolleyId <= 0) return Response.json({ error: "Select a moved trolley cycle." }, { status: 400 });
    if (!material || material.length > 120) return Response.json({ error: "Enter a material or part description (up to 120 characters)." }, { status: 400 });
    if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 1000000) return Response.json({ error: "Enter a valid quantity between 1 and 1,000,000." }, { status: 400 });
    if (!Number.isSafeInteger(requiredCoats) || requiredCoats < 1 || requiredCoats > 4) return Response.json({ error: "Required coats must be between 1 and 4." }, { status: 400 });
    if (!Number.isSafeInteger(requiredTopCoats) || requiredTopCoats < 0 || requiredTopCoats > 4) return Response.json({ error: "Required top coats must be between 0 and 4." }, { status: 400 });
    const sql = await db();
    const inserted = await sql.begin(async tx => {
      const [move] = await tx`SELECT id FROM trolleys WHERE id=${movedTrolleyId} AND moved_at IS NOT NULL FOR UPDATE`;
      if (!move) throw new Error("MOVED_CYCLE_NOT_AVAILABLE");
      return await tx`
        INSERT INTO coating_batches(moved_trolley_id,material,quantity,required_coats,required_top_coats,created_by)
        VALUES(${movedTrolleyId},${material},${quantity},${requiredCoats},${requiredTopCoats},${user.id}) RETURNING id
      `;
    });
    return Response.json({ id: inserted[0].id }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "MOVED_CYCLE_NOT_AVAILABLE") return Response.json({ error: "That moved trolley cycle is unavailable or already has a coating record." }, { status: 409 });
    if (typeof error === "object" && error && "code" in error && error.code === "23505") return Response.json({ error: "That moved trolley cycle already has a coating record." }, { status: 409 });
    console.error("Coating record create error", error);
    return Response.json({ error: "Could not create the coating record." }, { status: 500 });
  }
}