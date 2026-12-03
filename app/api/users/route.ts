import bcrypt from "bcryptjs";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET() {
  const actor = await currentUser();
  if (!actor || actor.role !== "admin") return Response.json({ error: "Administrator access required." }, { status: 403 });
  const sql = await db(); const users = await sql`SELECT id,username,role FROM app_users ORDER BY role DESC,username`;
  return Response.json(users.map(u => ({ ...u, id: Number(u.id) })));
}
export async function POST(request: Request) {
  const actor = await currentUser();
  if (!actor || actor.role !== "admin") return Response.json({ error: "Administrator access required." }, { status: 403 });
  try {
    const { username, password } = await request.json();
    const name = String(username || "").trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,32}$/.test(name)) return Response.json({ error: "Use 3–32 letters, numbers, dots, underscores or hyphens." }, { status: 400 });
    if (String(password || "").length < 10) return Response.json({ error: "Use a temporary password with at least 10 characters." }, { status: 400 });
    const sql = await db();
    const rows = await sql`INSERT INTO app_users(username,password_hash,role) VALUES(${name},${await bcrypt.hash(password,12)},'user') RETURNING id,username,role`;
    return Response.json({ ...rows[0], id: Number(rows[0].id) }, { status: 201 });
  } catch (e: unknown) {
    if (typeof e === "object" && e && "code" in e && e.code === "23505") return Response.json({ error: "That username is already in use." }, { status: 409 });
    console.error("Create user error", e); return Response.json({ error: "Could not create user." }, { status: 500 });
  }
}
export async function DELETE(request: Request) {
  const actor = await currentUser();
  if (!actor || actor.role !== "admin") return Response.json({ error: "Administrator access required." }, { status: 403 });
  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!id || id === actor.id) return Response.json({ error: "Choose another user account." }, { status: 400 });
  const sql = await db();
  const target = await sql`SELECT role FROM app_users WHERE id=${id}`;
  if (!target.length) return Response.json({ error: "User was not found." }, { status: 404 });
  if (target[0].role === "admin") return Response.json({ error: "The administrator account cannot be deleted here." }, { status: 400 });
  await sql`DELETE FROM app_users WHERE id=${id}`;
  return Response.json({ ok: true });
}
