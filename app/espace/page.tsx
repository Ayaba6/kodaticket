"use client";
import { useCallback, useEffect, useState } from "react";
import { call, supabase } from "@/lib/supabase";
import { message } from "@/lib/format";
import Agent from "./Agent";
import Supervisor from "./Supervisor";
import Admin from "./Admin";
import Partner from "./Partner";
import Password from "./Password";

export type Profile = { id: string; name: string; role: "agent" | "supervisor" | "admin" | "company" | "station"; station: string | null; city: string | null; company: string | null; must_change_password?: boolean };
const ROLES = { agent: "Agent", supervisor: "Superviseur", admin: "Super administrateur", company: "Compagnie", station: "Gare" };

export default function StaffPage() {
  const [profile, setProfile] = useState<Profile | null>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [changing, setChanging] = useState(false);
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState<"suivi" | "catalogue">("suivi");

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
    setBusy(true); setError("");
    const { error } = await supabase.auth.signInWithPassword({ email: String(f.get("email")), password: String(f.get("password")) });
    if (error) setError(/fetch|network/i.test(error.message) ? "Connexion impossible. Vérifiez votre réseau." : "Adresse ou mot de passe incorrect");
    else await load().catch((e) => setError(message(e)));
    setBusy(false);
  }

  if (profile === undefined) return <p>Chargement…</p>;
  if (profile === null) return (
    <form className="card grid login" onSubmit={login}>
      <img src="/images/logo.svg" alt="" width={112} height={60} />
      <h1>Espace pro</h1>
      <p className="soft">Pour les compagnies, les gares et l’équipe Kodaticket.</p>
      {error && <p className="msg bad" role="alert">{error}</p>}
      <label>Adresse e-mail<input name="email" type="email" required autoComplete="username" /></label>
      <label>Mot de passe<input name="password" type="password" required autoComplete="current-password" /></label>
      <button disabled={busy}>Se connecter</button>
    </form>
  );

  const forced = !!profile.must_change_password;
  return (
    <div className={profile.role === "agent" ? undefined : "wide"}>
      <div className="row" style={{ marginBottom: "1rem" }}>
        <div><strong>{profile.name}</strong><br />
          <span className="soft small">{ROLES[profile.role]}{profile.company && `, ${profile.company}`}{profile.station && `, ${profile.station} (${profile.city})`}</span></div>
        <div className="row">
          {!forced && <button className="alt" onClick={() => { setChanging(!changing); setNotice(""); }}>{changing ? "Annuler" : "Mot de passe"}</button>}
          <button className="alt" onClick={async () => { await supabase.auth.signOut(); setProfile(null); setChanging(false); setNotice(""); }}>Se déconnecter</button>
        </div>
      </div>
      {notice && <p className="msg good" role="status">{notice}</p>}
      {(forced || changing) && <Password forced={forced} onDone={async () => { await load(); setChanging(false); setNotice("Mot de passe changé. Vos autres appareils sont déconnectés."); }} />}
      {!forced && <>
      {profile.role === "agent" && <Agent profile={profile} />}
      {profile.role === "supervisor" && <Supervisor admin={false} />}
      {(profile.role === "company" || profile.role === "station") && <Partner />}
      {profile.role === "admin" && <>
        <nav className="tabs">
          <button className={tab === "suivi" ? "" : "alt"} aria-pressed={tab === "suivi"} onClick={() => setTab("suivi")}>Suivi</button>
          <button className={tab === "catalogue" ? "" : "alt"} aria-pressed={tab === "catalogue"} onClick={() => setTab("catalogue")}>Compagnies et comptes</button>
        </nav>
        {tab === "suivi" ? <Supervisor admin /> : <Admin me={profile.id} />}
      </>}
      </>}
    </div>
  );
}
