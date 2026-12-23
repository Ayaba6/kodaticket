"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { message } from "@/lib/format";
import { call } from "@/lib/supabase";

export default function FindTicket() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function find(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setError("");
    try {
      const r = await call<{ ok: boolean; token?: string; message?: string }>("find_order", { p_phone: f.get("phone"), p_reference: f.get("reference") });
      if (!r.ok) throw new Error(r.message);
      router.push(`/commande/${r.token}`); // la page de commande l'enregistre sur ce téléphone
    } catch (e) { setError(message(e)); setBusy(false); }
  }

  return (
    <form className="card grid login" onSubmit={find}>
      <h1>Retrouver mon ticket</h1>
      <p className="soft">Utile si vous avez changé de téléphone ou effacé votre navigateur.</p>
      <label>Téléphone donné à la réservation<input name="phone" type="tel" inputMode="tel" required autoComplete="tel" placeholder="70 00 00 00" /></label>
      <label>Référence de la commande<input name="reference" required maxLength={20} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="KT-1A2B3C4D" /></label>
      {error && <p className="msg bad" role="alert">{error}</p>}
      <button className="big" disabled={busy}>{busy ? "Recherche…" : "Retrouver mon ticket"}</button>
      <p className="soft small">La référence commence par KT. Elle est en haut de votre ticket et dans le message WhatsApp que vous avez gardé.</p>
    </form>
  );
}
