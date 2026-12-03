import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  if (user.role !== "admin") return Response.json({ error: "Administrator access required." }, { status: 403 });

  try {
    const { id: rawId } = await context.params;
    const id = Number(rawId);
    if (!Number.isSafeInteger(id) || id <= 0) return Response.json({ error: "Invalid coating report row." }, { status: 400 });
    const sql = await db();
    const removed = await sql.begin(async tx => {
      const [report] = await tx`SELECT batch_id FROM coating_report WHERE id=${id}`;
      if (!report) return false;
      const [batch] = await tx`SELECT id FROM coating_batches WHERE id=${report.batch_id} FOR UPDATE`;
      if (!batch) return false;
      const [lockedReport] = await tx`SELECT id FROM coating_report WHERE id=${id} FOR UPDATE`;
      if (!lockedReport) return false;
      await tx`DELETE FROM coating_report WHERE id=${id}`;
      await tx`DELETE FROM coating_events WHERE batch_id=${report.batch_id}`;
      await tx`DELETE FROM coating_batches WHERE id=${report.batch_id}`;
      return true;
    });
    if (!removed) return Response.json({ error: "Completed coating record was not found." }, { status: 404 });
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Admin coating report delete error", error);
    return Response.json({ error: "Could not delete this completed coating record." }, { status: 500 });
  }
}
