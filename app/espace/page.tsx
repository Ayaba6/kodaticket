"use client";
import { useCallback, useEffect, useState } from "react";
import { call, supabase } from "@/lib/supabase";
import { message } from "@/lib/format";
import { phoneDigits, phoneLogin } from "@/lib/phone";
import Agent from "./Agent";
import Console from "./console/Console";
import Gate from "./Gate";
import Partner from "./Partner";
import Password from "./Password";
import Secret from "./Secret";

export type Profile = { id: string; name: string; role: "agent" | "supervisor" | "admin" | "company" | "station"; station: string | null; city: string | null; company: string | null; phone?: string | null; must_change_password?: boolean };
const ROLES = { agent: "Agent", supervisor: "Superviseur", admin: "Super administrateur", company: "Compagnie", station: "Gare" };

export default function StaffPage() {
  const [profile, setProfile] = useState<Profile | null>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [changing, setChanging] = useState(false);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return setProfile(null);
    const p = await call<Profile | null>("my_profile");
    if (!p) { await supabase.auth.signOut(); setError("Ce compte n'a pas accès à l'espace pro"); }
    setProfile(p);
  }, []);
  useEffect(() => { load().catch((e) => { setError(message(e)); setProfile(null); }); }, [load]);

  async function login(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const who = String(f.get("who")).trim(), number = phoneDigits(who);
    if (!who.includes("@") && !number) return setError("Tapez votre numéro à 8 chiffres ou votre adresse e-mail");
    setBusy(true); setError("");
    const { error } = await supabase.auth.signInWithPassword({ email: who.includes("@") ? who : phoneLogin(number!), password: String(f.get("password")) });
    if (error) setError(/fetch|network/i.test(error.message) ? "Connexion impossible. Vérifiez votre réseau." : "Identifiant ou mot de passe incorrect");
    else await load().catch((e) => setError(message(e)));
    setBusy(false);
  }

  if (profile === undefined) return <div className="opening" role="status" aria-label="Chargement"><img src="/images/logo.svg" alt="" width={62} height={64} /></div>;
  if (profile === null) return (
    <Gate><form className="signin" onSubmit={login}>
      <h1>Espace pro</h1>
      <p className="soft">Pour les compagnies, les gares et l’équipe Kodaticket.</p>
      {error && <p className="msg bad" role="alert">{error}</p>}
      <label>Numéro de téléphone ou e-mail<input name="who" required autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} /></label>
      <Secret label="Mot de passe" name="password" autoComplete="current-password" />
      <button className="big" disabled={busy}>{busy ? "Connexion…" : "Se connecter"}</button>
      <p className="soft small">Mot de passe oublié ? Demandez-en un nouveau à Kodaticket.</p>
      <a className="back" href="/">Je suis voyageur, réserver un ticket</a>
    </form></Gate>
  );

  const forced = !!profile.must_change_password;
  const signOut = async () => { await supabase.auth.signOut(); setProfile(null); setChanging(false); setNotice(""); };
  const account = { profile, reload: load, signOut };
  if (forced) return (
    <Gate>
      <p className="hi">Bonjour <strong>{profile.name}</strong></p>
      <Password forced onDone={load} />
      <button className="back" onClick={signOut}>Se déconnecter</button>
    </Gate>
  );
  if (profile.role === "agent") return <Agent {...account} />;
  if (profile.role === "admin" || profile.role === "supervisor") return <Console {...account} />;
  return (
    <div className="wide">
      <div className="row" style={{ marginBottom: "1rem" }}>
        <div><strong>{profile.name}</strong><br />
          <span className="soft small">{ROLES[profile.role]}{profile.company && `, ${profile.company}`}{profile.station && `, ${profile.station} (${profile.city})`}</span></div>
        <div className="row">
          <button className="alt" onClick={() => { setChanging(!changing); setNotice(""); }}>{changing ? "Annuler" : "Mot de passe"}</button>
          <button className="alt" onClick={signOut}>Se déconnecter</button>
        </div>
      </div>
      {notice && <p className="msg good" role="status">{notice}</p>}
      {changing && <Password forced={false} onDone={async () => { await load(); setChanging(false); setNotice("Mot de passe changé. Vos autres appareils sont déconnectés."); }} />}
      <Partner />
    </div>
  );
}
