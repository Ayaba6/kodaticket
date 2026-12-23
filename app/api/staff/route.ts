import { serviceClient } from "@/lib/server";
import { passwordProblem } from "@/lib/password";
import { phoneDigits, phoneLogin } from "@/lib/phone";

const fail = (error: string, status = 400) => Response.json({ error }, { status });
const OLD_DB = "La base n’est pas à jour : exécutez dans Supabase le dernier fichier du dossier supabase/migrations.";

async function admin(req: Request) {
  const jwt = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!jwt) return { refused: fail("Non connecté", 401) };
  const db = serviceClient();
  const { data: auth } = await db.auth.getUser(jwt);
  if (!auth.user) return { refused: fail("Non connecté", 401) };
  const { data: allowed } = await db.rpc("is_active_admin", { p_id: auth.user.id });
  if (allowed !== true) return { refused: fail("Accès refusé", 403) };
  return { db, me: auth.user.id };
}

/** Création d'un compte, réservée au super administrateur. Un agent se connecte avec son numéro, les autres avec leur e-mail. */
export async function POST(req: Request) {
  const who = await admin(req);
  if (who.refused) return who.refused;
  const { db, me } = who;

  const { email, phone, password, name, role, station, company } = await req.json().catch(() => ({}));
  if (!["agent", "supervisor", "admin", "company", "station"].includes(role)) return fail("Rôle invalide");
  const isAgent = role === "agent";
  if (![password, name, ...(isAgent ? [] : [email])].every((v) => typeof v === "string" && v.trim())) return fail("Champs manquants");
  const number = isAgent ? phoneDigits(phone) : null;
  if (isAgent && !number) return fail("Numéro de téléphone invalide (8 chiffres)");
  const problem = passwordProblem(password);
  if (problem) return fail(problem);
  const needsStation = isAgent || role === "station";
  if (needsStation && !station) return fail("Choisissez la gare du compte");
  if (role === "company" && !company) return fail("Choisissez la compagnie du compte");

  const { data: created, error } = await db.auth.admin.createUser({ email: number ? phoneLogin(number) : email.trim(), password, email_confirm: true });
  if (error || !created.user) {
    if (error?.code === "weak_password") return fail("Mot de passe refusé : choisissez-en un plus difficile à deviner");
    return fail(isAgent ? "Compte non créé : ce numéro a peut-être déjà un compte" : "Compte non créé : adresse déjà utilisée ou invalide");
  }
  const { error: profileError } = await db.rpc("create_profile", {
    p_id: created.user.id, p_name: name, p_role: role, p_station: needsStation ? station : null, p_by: me,
    p_company: role === "company" ? company : null, ...(number && { p_phone: number }),
  });
  if (profileError) {
    await db.auth.admin.deleteUser(created.user.id);
    return fail(profileError.code === "PGRST202" ? OLD_DB : "Compte non créé");
  }
  return Response.json({ ok: true });
}

/** Changer le numéro de connexion d'un agent. Son mot de passe ne change pas. */
export async function PUT(req: Request) {
  const who = await admin(req);
  if (who.refused) return who.refused;
  const { db, me } = who;
  const { id, phone } = await req.json().catch(() => ({}));
  const number = phoneDigits(phone);
  if (typeof id !== "string") return fail("Compte invalide");
  if (!number) return fail("Numéro de téléphone invalide (8 chiffres)");
  const { data: old, error } = await db.rpc("set_agent_phone", { p_id: id, p_phone: number, p_by: me });
  if (error) return fail(error.code === "PGRST202" ? OLD_DB : error.code === "P0001" ? error.message : "Numéro non enregistré");
  const { error: refused } = await db.auth.admin.updateUserById(id, { email: phoneLogin(number), email_confirm: true });
  if (refused) {
    await db.rpc("set_agent_phone", { p_id: id, p_phone: old, p_by: me });
    return fail("Numéro non enregistré, réessayez");
  }
  return Response.json({ ok: true });
}
