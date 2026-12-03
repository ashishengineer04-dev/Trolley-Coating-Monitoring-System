import { timingSafeEqual } from "node:crypto";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";

function sameSecret(a: string, b?: string) {
  if (!b) return false;
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  if (user.role !== "admin") return Response.json({ error: "Only an administrator can delete a trolley." }, { status: 403 });

  try {
    const { password } = await request.json();
    // 🔴 CHANGE HERE: Configure DELETE_ACTION_PASSWORD in the server environment.
    if (!sameSecret(String(password || ""), process.env.DELETE_ACTION_PASSWORD)) return Response.json({ error: "Delete password is incorrect." }, { status: 403 });
    const { id: rawId } = await context.params;
    const id = Number(rawId);
    if (!Number.isSafeInteger(id) || id <= 0) return Response.json({ error: "Invalid trolley entry." }, { status: 400 });
    const sql = await db();
    const archived = await sql.begin(async tx => {
      const [row] = await tx`SELECT id,trolley_no,paint_type,entered_at,moved_at FROM trolleys WHERE id=${id} FOR UPDATE`;
      if (!row) return false;
      await tx`INSERT INTO deleted_trolleys(original_trolley_id,trolley_no,paint_type,entered_at,moved_at,deleted_by) VALUES(${row.id},${row.trolley_no},${row.paint_type},${row.entered_at},${row.moved_at},${user.id})`;
      await tx`DELETE FROM trolleys WHERE id=${id}`;
      return true;
    });
    if (!archived) return Response.json({ error: "Trolley entry was not found." }, { status: 404 });
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Delete trolley error", error);
    return Response.json({ error: "Could not delete trolley entry." }, { status: 500 });
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  try {
    const { password } = await request.json();
    // 🔴 CHANGE HERE: Configure MOVE_ACTION_PASSWORD in the server environment.
    if (!sameSecret(String(password || ""), process.env.MOVE_ACTION_PASSWORD)) return Response.json({ error: "Move password is incorrect." }, { status: 403 });
    const { id: rawId } = await context.params;
    const id = Number(rawId);
    if (!Number.isSafeInteger(id) || id <= 0) return Response.json({ error: "Invalid trolley entry." }, { status: 400 });
    const sql = await db();

    // Admins can override the cooling window; Operators must meet the strict 1–5 hour rule.
    const result = user.role === "admin"
      ? await sql`UPDATE trolleys SET moved_at=NOW(),moved_by=${user.id} WHERE id=${id} AND moved_at IS NULL RETURNING id`
      : await sql`UPDATE trolleys SET moved_at=NOW(),moved_by=${user.id} WHERE id=${id} AND moved_at IS NULL AND entered_at < NOW()-INTERVAL '1 hour' AND entered_at > NOW()-INTERVAL '5 hours' RETURNING id`;

    if (!result.length) {
      const error = user.role === "admin"
        ? "Trolley entry was not found or has already been moved."
        : "Operators can move a trolley only after 1 hour and before 5 hours have elapsed.";
      return Response.json({ error }, { status: 409 });
    }
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Move trolley error", error);
    return Response.json({ error: "Could not move trolley." }, { status: 500 });
  }
}
