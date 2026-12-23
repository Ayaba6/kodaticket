"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { message } from "@/lib/format";
import { MIN_PASSWORD } from "@/lib/password";
import { supabase } from "@/lib/supabase";

export default function Password({ forced, onDone }: { forced: boolean; onDone: () => Promise<void> }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const next = String(f.get("next"));
    if (next !== f.get("again")) return setError("Les deux nouveaux mots de passe sont différents");
    setBusy(true); setError("");
    try {
      const { data } = await supabase.auth.getUser();
      await api("/api/password", "POST", { current: f.get("current"), next });
      // Nouvelle session ici, et déconnexion des autres appareils.
      const { error } = await supabase.auth.signInWithPassword({ email: data.user!.email!, password: next });
      if (error) { await supabase.auth.signOut({ scope: "local" }); }
      else await supabase.auth.signOut({ scope: "others" });
      await onDone();
    } catch (e) { setError(message(e)); }
    setBusy(false);
  }

  return (
    <form className="card grid" onSubmit={submit}>
      <h2>{forced ? "Choisissez votre mot de passe" : "Changer mon mot de passe"}</h2>
      {forced && <p className="soft">Celui que vous avez reçu est provisoire. Choisissez le vôtre pour ouvrir votre espace.</p>}
      {error && <p className="msg bad" role="alert">{error}</p>}
      <label>{forced ? "Mot de passe provisoire" : "Mot de passe actuel"}<input name="current" type="password" required autoComplete="current-password" /></label>
      <label>Nouveau mot de passe ({MIN_PASSWORD} caractères minimum)<input name="next" type="password" required minLength={MIN_PASSWORD} autoComplete="new-password" /></label>
      <label>Répétez le nouveau mot de passe<input name="again" type="password" required autoComplete="new-password" /></label>
      <button disabled={busy}>Enregistrer le mot de passe</button>
    </form>
  );
}
