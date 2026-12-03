import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";
export async function GET(_request: Request, context: { params: Promise<{ kind: string }> }) {
  if (!await currentUser()) return Response.json({ error: "Sign in required." }, { status: 401 });
  const { kind } = await context.params;
  if (kind !== "moved" && kind !== "deleted") return Response.json({ error: "Unknown report." }, { status: 404 });
  try {
    const sql = await db();
    const rows = kind === "moved"
      ? await sql.unsafe("SELECT id,trolley_no,paint_type,entered_at,moved_at,NULL::timestamptz AS deleted_at FROM trolleys WHERE moved_at IS NOT NULL ORDER BY moved_at DESC")
      : await sql.unsafe("SELECT id,trolley_no,paint_type,entered_at,moved_at,deleted_at FROM deleted_trolleys ORDER BY deleted_at DESC");
    return Response.json(rows);
  } catch (error) {
    console.error("History report error", error);
    return Response.json({ error: "Could not load this trolley report." }, { status: 500 });
  }
}
