import { serviceClient } from "@/lib/server";
import { passwordProblem } from "@/lib/password";

const fail = (error: string, status = 400) => Response.json({ error }, { status });

/** Création d'un compte du personnel, réservée aux administrateurs. */
export async function POST(req: Request) {
  const jwt = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!jwt) return fail("Non connecté", 401);
  const db = serviceClient();
  const { data: auth } = await db.auth.getUser(jwt);
  if (!auth.user) return fail("Non connecté", 401);
  const { data: allowed } = await db.rpc("is_active_admin", { p_id: auth.user.id });
  if (allowed !== true) return fail("Accès refusé", 403);

  const { email, password, name, role, station, company } = await req.json().catch(() => ({}));
  if (![email, password, name].every((v) => typeof v === "string" && v.trim())) return fail("Champs manquants");
  const problem = passwordProblem(password);
  if (problem) return fail(problem);
  if (!["agent", "supervisor", "admin", "company", "station"].includes(role)) return fail("Rôle invalide");
  const needsStation = role === "agent" || role === "station";
  if (needsStation && !station) return fail("Choisissez la gare du compte");
  if (role === "company" && !company) return fail("Choisissez la compagnie du compte");

  const { data: created, error } = await db.auth.admin.createUser({ email: email.trim(), password, email_confirm: true });
  if (error || !created.user) return fail("Compte non créé : adresse déjà utilisée ou invalide");
  const { error: profileError } = await db.rpc("create_profile", {
    p_id: created.user.id, p_name: name, p_role: role, p_station: needsStation ? station : null, p_by: auth.user.id,
    p_company: role === "company" ? company : null,
  });
  if (profileError) {
    await db.auth.admin.deleteUser(created.user.id);
    return fail("Compte non créé");
  }
  return Response.json({ ok: true });
}
