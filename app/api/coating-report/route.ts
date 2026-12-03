import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!await currentUser()) return Response.json({ error: "Sign in required." }, { status: 401 });
  try {
    const sql = await db();
    const rows = await sql`
      SELECT r.id,r.batch_id,'CT-' || LPAD(r.batch_id::text,6,'0') AS batch_code,
        r.trolley_no,r.paint_type,r.material,r.quantity,r.required_coats,r.required_top_coats,r.completed_coats,r.applied_top_coats,
        r.total_applications,r.moved_at,r.batch_created_at,r.completed_at,u.username AS completed_by,
        COALESCE((
          SELECT json_agg(json_build_object(
            'coat_type',e.coat_type,'coat_number',e.coat_number,'attempt_number',e.attempt_number,'notes',e.notes,
            'recorded_at',e.recorded_at,'recorded_by',operator.username
          ) ORDER BY e.coat_number,e.attempt_number)
          FROM coating_events e LEFT JOIN app_users operator ON operator.id=e.recorded_by
          WHERE e.batch_id=r.batch_id
        ),'[]'::json) AS applications
      FROM coating_report r
      LEFT JOIN app_users u ON u.id=r.completed_by
      ORDER BY r.completed_at DESC
    `;
    return Response.json(rows);
  } catch (error) {
    console.error("Coating report load error", error);
    return Response.json({ error: "Could not load the coating report." }, { status: 500 });
  }
}
