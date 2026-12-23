// Vérifie le projet Supabase configuré. Lecture seule, n'affiche jamais les clés.
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
let failed = false;
const report = (ok, label, help) => {
  console.log(`${ok ? "OK      " : "ÉCHEC   "}${label}${ok || !help ? "" : `\n        -> ${help}`}`);
  if (!ok) failed = true;
};

const missing = Object.entries({ NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey, SUPABASE_SERVICE_ROLE_KEY: serviceKey })
  .filter(([, v]) => !v).map(([k]) => k);
if (missing.length) {
  report(false, "Clés dans .env", `Il manque : ${missing.join(", ")}`);
  process.exit(1);
}
if (anonKey === serviceKey || anonKey.startsWith("sb_secret_")) {
  report(false, "Clé publique", "La clé secrète est à la place de la clé publique : corrigez avant de lancer l'application");
  process.exit(1);
}

const options = { auth: { persistSession: false, autoRefreshToken: false } };
const anon = createClient(url, anonKey, options);
const service = createClient(url, serviceKey, options);
const none = "00000000-0000-0000-0000-000000000000";
const denied = (e) => e?.code === "42501" || /permission denied/i.test(e?.message ?? "");

const [find, history, journey, overview, password, partner, places, pay, admin, bucket, settings, ...tables] = await Promise.all([
  anon.rpc("find_order", { p_phone: "", p_reference: "" }),
  anon.rpc("agent_history", { p_month: "2026-01-01" }),
  anon.rpc("open_day", { p_lat: 0, p_lng: 0, p_accuracy: 0 }),
  anon.rpc("admin_overview", { p_days: 30 }),
  anon.rpc("note_password", { p_id: none, p_by: none, p_provisional: true }),
  anon.rpc("partner_dashboard"),
  anon.rpc("list_places"),
  anon.rpc("confirm_payment", { p_token: none, p_provider: "controle", p_ref: "controle", p_amount: 0 }),
  service.rpc("is_active_admin", { p_id: none }),
  service.storage.getBucket("preuves"),
  fetch(`${url}/auth/v1/settings`, { headers: { apikey: anonKey } }).then((r) => r.json()).catch(() => null),
  ...["orders", "payments", "profiles", "agent_days", "audit_log"].map((t) => anon.from(t).select("*").limit(1)),
]);

report(!places.error, "Connexion et base installée", `${places.error?.message}. Vérifiez l'URL, la clé publique et l'exécution de 0001_init.sql`);
report(denied(partner.error), "Comptes compagnie et gare installés", "Exécutez 0002_comptes_clients.sql dans SQL Editor");
report(denied(password.error), "Mots de passe provisoires installés", "Exécutez 0003_mots_de_passe.sql dans SQL Editor");
report(denied(overview.error), "Tableau de bord installé", "Exécutez 0004_tableau_de_bord.sql dans SQL Editor");
report(denied(journey.error), "Journée de l'agent à jour", "Exécutez 0005_journee_sans_selfie_ni_caisse.sql dans SQL Editor");
report(denied(history.error), "Compte et historique de l'agent installés", "Exécutez 0006_compte_agent.sql dans SQL Editor");
report(find.data?.ok === false, "Recherche d'un ticket installée", "Exécutez 0007_retrouver_ticket.sql dans SQL Editor");
report(!admin.error, "Clé secrète du serveur", admin.error?.message);
report(denied(pay.error), "Un visiteur ne peut pas confirmer un paiement", pay.error?.message ?? "Accès ouvert !");
report(tables.every((t) => denied(t.error)), "Les tables sont fermées aux visiteurs", "Au moins une table n'a pas répondu « accès refusé »");
report(bucket.data?.public === false, "Espace photos privé", bucket.error?.message ?? "Le bucket « preuves » est public");
report(settings?.disable_signup === true, "Inscriptions publiques désactivées", "Authentication > Sign In / Providers > Allow new users to sign up");
process.exitCode = failed ? 1 : 0;
