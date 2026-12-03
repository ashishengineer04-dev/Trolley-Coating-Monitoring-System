import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET() {
  if (!await currentUser()) return Response.json({ error: "Sign in required." }, { status: 401 });
  try { const sql = await db(); const rows = await sql`SELECT id,trolley_no,paint_type,entered_at,moved_at FROM trolleys WHERE moved_at IS NULL ORDER BY entered_at DESC`; return Response.json(rows); }
  catch (e) { console.error("Trolley list error", e); return Response.json({ error: "Could not load trolley records." }, { status: 500 }); }
}
export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in required." }, { status: 401 });
  try {
    const { trolleyNo, paint } = await request.json();
    const no = String(trolleyNo || "").trim().toUpperCase();
    if (!no || no.length > 40) return Response.json({ error: "Enter a trolley number (up to 40 characters)." }, { status: 400 });
    if (paint !== "G" && paint !== "M") return Response.json({ error: "Select Geomet or Magni paint type." }, { status: 400 });
    const sql = await db();
    const result = await sql`INSERT INTO trolleys(trolley_no,paint_type,entered_by) VALUES(${no},${paint},${user.id}) RETURNING id`;
    return Response.json({ id: result[0].id }, { status: 201 });
  } catch (e: unknown) {
    if (typeof e === "object" && e && "code" in e && e.code === "23505") return Response.json({ error: "That trolley number is already in the Trolley cooling report." }, { status: 409 });
    console.error("Trolley create error", e); return Response.json({ error: "Could not save trolley entry." }, { status: 500 });
  }
}
