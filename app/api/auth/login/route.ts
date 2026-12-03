import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { setSession } from "@/lib/auth";

export async function POST(request: Request) {
  try {
    const { username, password } = await request.json();
    const name = String(username || "").trim().toLowerCase();
    if (!name || !password) return Response.json({ error: "Enter your username and password." }, { status: 400 });
    const sql = await db();
    // 🔴 CHANGE HERE: The initial administrator credentials come from the server environment.
    const adminName = process.env.ADMIN_USERNAME?.trim().toLowerCase();
    const adminPassword = process.env.ADMIN_PASSWORD;
    if (!adminName || !adminPassword) return Response.json({ error: "Admin setup is incomplete. Set ADMIN_USERNAME and ADMIN_PASSWORD." }, { status: 503 });
    const existingAdmin = await sql`SELECT id FROM app_users WHERE role = 'admin' LIMIT 1`;
    if (!existingAdmin.length) await sql`INSERT INTO app_users (username,password_hash,role) VALUES (${adminName},${await bcrypt.hash(adminPassword,12)},'admin') ON CONFLICT (username) DO NOTHING`;
    const found = await sql`SELECT id,username,password_hash,role FROM app_users WHERE username=${name} LIMIT 1`;
    if (!found.length || !(await bcrypt.compare(String(password), found[0].password_hash))) return Response.json({ error: "Username or password is incorrect." }, { status: 401 });
    const user = { id: Number(found[0].id), username: found[0].username, role: found[0].role as "admin" | "user" };
    await setSession(user);
    return Response.json({ user });
  } catch (e) { console.error("Sign in error", e); return Response.json({ error: "Unable to sign in. Check database and server settings." }, { status: 500 }); }
}
