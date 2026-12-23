// Imite la petite partie de l'API Supabase utilisée par Kodaticket.
// DÉMO LOCALE UNIQUEMENT : données en mémoire, effacées à l'arrêt.
import http from "node:http";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { seedHistory } from "./history.mjs";
import { createDb, seedDemo, rpc, as, DEMO_PASSWORD } from "./db.mjs";

const PORT = Number(process.env.DEMO_DB_PORT ?? 54321);
const db = await createDb();
await seedDemo(db);
await seedHistory(db);
const sessions = new Map(); // jeton -> utilisateur
const refresh = new Map();
const picture = readFileSync(new URL("../public/images/partage.png", import.meta.url));
const files = new Map([["demo/ticket.jpg", picture]]);
const signed = new Map();

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function session(user) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const access_token = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: user.id, exp, role: "authenticated" })}.${randomUUID()}`;
  const refresh_token = randomUUID();
  sessions.set(access_token, user);
  refresh.set(refresh_token, user);
  return { access_token, refresh_token, token_type: "bearer", expires_in: 3600, expires_at: exp, user };
}
const publicUser = (u) => ({ id: u.id, email: u.email, aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() });

async function handle(req) {
  const url = new URL(req.url);
  const path = decodeURIComponent(url.pathname);
  const bearer = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  const service = bearer === "demo-service";
  const user = sessions.get(bearer);
  const role = service ? "service_role" : user ? "authenticated" : "anon";
  const json = (body, status = 200) => Response.json(body, { status });
  const fail = (message, status = 400) => json({ message, msg: message, error: message, code: String(status) }, status);

  if (path.startsWith("/rest/v1/rpc/") && req.method === "POST") {
    return json(await rpc(db, role, user?.id, path.slice(13), JSON.parse((await req.text()) || "{}")));
  }
  if (path === "/auth/v1/token") {
    const body = await req.json();
    if (url.searchParams.get("grant_type") === "refresh_token") {
      const u = refresh.get(body.refresh_token);
      return u ? json(session(u)) : fail("Session expirée", 401);
    }
    const { rows } = await db.query("select id, email from auth.users where email = $1 and password = $2", [body.email, body.password]);
    return rows[0] ? json(session(publicUser(rows[0]))) : fail("Invalid login credentials");
  }
  if (path === "/auth/v1/user") return user ? json(user) : fail("Non connecté", 401);
  if (path === "/auth/v1/logout") { if (url.searchParams.get("scope") !== "others") sessions.delete(bearer); return new Response(null, { status: 204 }); }
  if (path === "/auth/v1/admin/users" && req.method === "POST") {
    if (!service) return fail("Interdit", 403);
    const body = await req.json();
    const { rows } = await db.query("insert into auth.users (email, password) values ($1, $2) returning id, email", [body.email, body.password]);
    return json(publicUser(rows[0]));
  }
  if (path.startsWith("/auth/v1/admin/users/") && req.method === "DELETE") {
    if (!service) return fail("Interdit", 403);
    await db.query("delete from auth.users where id = $1", [path.split("/").pop()]);
    return json({});
  }
  if (path.startsWith("/auth/v1/admin/users/") && req.method === "PUT") {
    if (!service) return fail("Interdit", 403);
    const { email, password } = await req.json();
    const { rows } = await db.query("update auth.users set password = coalesce($2, password), email = coalesce($3, email) where id = $1 returning id, email", [path.split("/").pop(), password ?? null, email ?? null]);
    return rows[0] ? json(publicUser(rows[0])) : fail("Introuvable", 404);
  }
  if (path.startsWith("/storage/v1/object/sign/preuves/")) {
    const name = path.slice(32);
    if (req.method === "GET") {
      if (signed.get(url.searchParams.get("token")) !== name) return fail("Lien invalide", 403);
      return new Response(files.get(name), { headers: { "content-type": "image/jpeg" } });
    }
    const ok = await as(db, role, user?.id, async (tx) => (await tx.query("select 1 from storage.objects where name = $1", [name])).rows.length);
    if (!ok) return fail("Introuvable", 404);
    const token = randomUUID();
    signed.set(token, name);
    return json({ signedURL: `/object/sign/preuves/${name}?token=${token}` });
  }
  if (path.startsWith("/storage/v1/object/preuves/") && req.method === "POST") {
    const name = path.slice(27);
    const file = [...(await req.formData()).values()].find((v) => typeof v !== "string");
    await as(db, role, user?.id, (tx) => tx.query("insert into storage.objects (bucket_id, name) values ('preuves', $1)", [name]));
    files.set(name, await file.arrayBuffer());
    return json({ Id: randomUUID(), Key: `preuves/${name}` });
  }
  return fail("Route inconnue", 404);
}

http.createServer(async (req, res) => {
  const cors = {
    "access-control-allow-origin": "*", "access-control-allow-methods": "*",
    "access-control-allow-headers": req.headers["access-control-request-headers"] ?? "*",
  };
  if (req.method === "OPTIONS") return res.writeHead(204, cors).end();
  let out;
  try {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    out = await handle(new Request(`http://127.0.0.1:${PORT}${req.url}`, { method: req.method, headers: req.headers, body }));
  } catch (e) {
    out = Response.json({ message: e.message, code: e.code ?? "400" }, { status: 400 });
  }
  res.writeHead(out.status, { ...Object.fromEntries(out.headers), ...cors });
  res.end(Buffer.from(await out.arrayBuffer()));
}).listen(PORT, "127.0.0.1", () => {
  console.log(`Base de démo prête : http://127.0.0.1:${PORT}`);
  console.log(`Comptes : 70112233 (agent), superviseur@demo.test, admin@demo.test, compagnie@demo.test, gare@demo.test (mot de passe : ${DEMO_PASSWORD})`);
});
