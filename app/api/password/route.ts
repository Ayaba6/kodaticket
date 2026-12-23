import { createClient } from "@supabase/supabase-js";
import { serviceClient } from "@/lib/server";
import { passwordProblem } from "@/lib/password";

const fail = (error: string, status = 400) => Response.json({ error }, { status });

async function caller(req: Request) {
  const jwt = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!jwt) return null;
  const db = serviceClient();
  const { data } = await db.auth.getUser(jwt);
  return data.user ? { db, user: data.user } : null;
}

/** Changer son propre mot de passe : l'actuel est exigé. */
export async function POST(req: Request) {
  const who = await caller(req);
  if (!who?.user.email) return fail("Non connecté", 401);
  const { current, next } = await req.json().catch(() => ({}));
  if (typeof current !== "string" || !current) return fail("Mot de passe actuel requis");
  const problem = passwordProblem(next);
  if (problem) return fail(problem);
  if (next === current) return fail("Choisissez un mot de passe différent de l'actuel");

  const check = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: wrong } = await check.auth.signInWithPassword({ email: who.user.email, password: current });
  if (wrong) return wrong.status === 429 ? fail("Trop d'essais, attendez quelques minutes", 429) : fail("Mot de passe actuel incorrect");

  const { error } = await who.db.auth.admin.updateUserById(who.user.id, { password: next });
  if (error) return fail("Mot de passe refusé : choisissez-en un plus difficile à deviner");
  const { error: noted } = await who.db.rpc("note_password", { p_id: who.user.id, p_by: who.user.id, p_provisional: false });
  if (noted) return fail("Mot de passe changé, mais le compte reste bloqué. Contactez Kodaticket.", 500);
  return Response.json({ ok: true });
}

/** Donner un nouveau mot de passe provisoire à un compte : super administrateur seulement. */
export async function PUT(req: Request) {
  const who = await caller(req);
  if (!who) return fail("Non connecté", 401);
  const { data: allowed } = await who.db.rpc("is_active_admin", { p_id: who.user.id });
  if (allowed !== true) return fail("Accès refusé", 403);
  const { id, password } = await req.json().catch(() => ({}));
  if (typeof id !== "string") return fail("Compte invalide");
  if (id === who.user.id) return fail("Pour votre compte, utilisez « Mot de passe » en haut de la page");
  const problem = passwordProblem(password);
  if (problem) return fail(problem);
  // On bloque d'abord : si la suite échoue, le compte n'est jamais ouvert par erreur.
  const { error: noted } = await who.db.rpc("note_password", { p_id: id, p_by: who.user.id, p_provisional: true });
  if (noted) return fail("Compte introuvable");
  const { error } = await who.db.auth.admin.updateUserById(id, { password });
  if (error) return fail("Mot de passe refusé : choisissez-en un plus difficile à deviner");
  return Response.json({ ok: true });
}
