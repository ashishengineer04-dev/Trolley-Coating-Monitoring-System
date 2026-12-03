import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  if (user.role !== "admin") return Response.json({ error: "Administrator access required." }, { status: 403 });

  try {
    const { id: rawId } = await context.params;
    const id = Number(rawId);
    if (!Number.isSafeInteger(id) || id <= 0) return Response.json({ error: "Invalid coating record." }, { status: 400 });
    const sql = await db();
    const removed = await sql.begin(async tx => {
      const [batch] = await tx`SELECT id FROM coating_batches WHERE id=${id} FOR UPDATE`;
      if (!batch) return false;
      await tx`DELETE FROM coating_report WHERE batch_id=${id}`;
      await tx`DELETE FROM coating_events WHERE batch_id=${id}`;
      await tx`DELETE FROM coating_batches WHERE id=${id}`;
      return true;
    });
    if (!removed) return Response.json({ error: "Coating record was not found." }, { status: 404 });
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Admin coating record delete error", error);
    return Response.json({ error: "Could not delete this coating record." }, { status: 500 });
  }
}
