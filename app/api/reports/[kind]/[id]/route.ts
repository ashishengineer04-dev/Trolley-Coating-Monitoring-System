import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export async function DELETE(_request: Request, context: { params: Promise<{ kind: string; id: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  if (user.role !== "admin") return Response.json({ error: "Administrator access required." }, { status: 403 });

  try {
    const { kind, id: rawId } = await context.params;
    const id = Number(rawId);
    if (kind !== "moved" && kind !== "deleted") return Response.json({ error: "Unknown report." }, { status: 404 });
    if (!Number.isSafeInteger(id) || id <= 0) return Response.json({ error: "Invalid report row." }, { status: 400 });
    const sql = await db();

    const removed = await sql.begin(async tx => {
      if (kind === "deleted") {
        const rows = await tx`DELETE FROM deleted_trolleys WHERE id=${id} RETURNING id`;
        return rows.length > 0;
      }

      const [row] = await tx`SELECT id FROM trolleys WHERE id=${id} AND moved_at IS NOT NULL FOR UPDATE`;
      if (!row) return false;
      const [batch] = await tx`SELECT id FROM coating_batches WHERE moved_trolley_id=${id} FOR UPDATE`;
      if (batch) {
        await tx`DELETE FROM coating_report WHERE batch_id=${batch.id}`;
        await tx`DELETE FROM coating_events WHERE batch_id=${batch.id}`;
        await tx`DELETE FROM coating_batches WHERE id=${batch.id}`;
      }
      await tx`DELETE FROM trolleys WHERE id=${id}`;
      return true;
    });

    if (!removed) return Response.json({ error: "Report row was not found." }, { status: 404 });
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Admin report delete error", error);
    return Response.json({ error: "Could not delete this report row." }, { status: 500 });
  }
}
