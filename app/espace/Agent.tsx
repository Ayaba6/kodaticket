"use client";
import { useState } from "react";
import { call } from "@/lib/supabase";
import { getPosition, uploadPhoto } from "@/lib/device";
import { clock, day, francs, isoDay } from "@/lib/format";
import { useLive } from "@/lib/useLive";
import type { Profile } from "./page";

type Day = { status: "pending" | "open" | "rejected" | "closed"; opened_at: string; distance_m: number; opening_cash: number; remaining_cash: number; closing_cash: number | null; expected_cash: number | null };
type Order = { id: string; reference: string; status: "paid" | "confirmed"; name: string; phone: string; to: string; date: string; time: string; price: number; paid_at: string; ticket_number: string | null; seat: string | null; locked: boolean };
type Act = (action: () => Promise<unknown>) => Promise<boolean>;

export default function Agent({ profile }: { profile: Profile }) {
  const { data, error, busy, act } = useLive<{ day: Day | null; orders: Order[] }>("agent_dashboard");
  const [closing, setClosing] = useState(false);
  if (!data) return <p>{error || "Chargement…"}</p>;
  const { day: d, orders } = data;
  const alert = error && <p className="msg bad" role="alert">{error}</p>;

  if (d?.status === "pending") return <>{alert}<p className="msg warn"><strong>En attente du superviseur.</strong> Votre position est à {d.distance_m} m de la gare ou trop imprécise. Les commandes s’afficheront après son accord.</p></>;

  if (d?.status !== "open") return (
    <>
      {alert}
      {d?.status === "rejected" && <p className="msg bad">Votre dernière ouverture a été refusée. Rendez-vous à la gare puis recommencez.</p>}
      {d?.status === "closed" && <p className="msg good">Dernière journée fermée. Caisse comptée : {francs(d.closing_cash!)}, attendue : {francs(d.expected_cash!)}, écart : {francs(d.closing_cash! - d.expected_cash!)}.</p>}
      <form className="card grid" onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        act(async () => {
          const pos = await getPosition();
          const selfie = await uploadPhoto(f.get("selfie") as File, profile.id);
          await call("open_day", { p_lat: pos.lat, p_lng: pos.lng, p_accuracy: pos.accuracy, p_cash: Number(f.get("cash")), p_selfie: selfie });
        });
      }}>
        <h1>Ouvrir ma journée</h1>
        <p className="soft">Faites-le une fois à la gare. Votre position est envoyée à l’ouverture, à chaque ticket validé et à la fermeture, et consultée par votre superviseur.</p>
        <label>Fonds de caisse (F)<input name="cash" type="number" inputMode="numeric" min={0} step={1} required /></label>
        <label>Selfie à la gare<input name="selfie" type="file" accept="image/*" capture="user" required /></label>
        <button disabled={busy}>{busy ? "Envoi de la position…" : "Ouvrir ma journée"}</button>
      </form>
    </>
  );

  const todo = orders.filter((o) => o.status === "paid");
  const ready = orders.filter((o) => o.status === "confirmed");
  return (
    <>
      {alert}
      {d.opened_at.slice(0, 10) !== isoDay() && <p className="msg warn"><strong>Cette journée date d’hier ou avant.</strong> Fermez-la puis ouvrez celle d’aujourd’hui : la gare ne prend pas de commande du jour en attendant.</p>}
      <div className="card row">
        <div><span className="soft small">Caisse restante</span><div className="figure" style={d.remaining_cash < 0 ? { color: "var(--red)" } : undefined}>{francs(d.remaining_cash)}</div></div>
        <div className="small soft">Ouverte le {clock(d.opened_at)}<br />à {d.distance_m} m de la gare</div>
        <button className="alt" onClick={() => setClosing(!closing)}>{closing ? "Annuler" : "Fermer ma journée"}</button>
      </div>
      {closing && (
        <form className="card grid" onSubmit={(e) => {
          e.preventDefault();
          const cash = Number(new FormData(e.currentTarget).get("cash"));
          act(async () => { const pos = await getPosition(); await call("close_day", { p_lat: pos.lat, p_lng: pos.lng, p_cash: cash }); })
            .then((ok) => ok && setClosing(false));
        }}>
          {todo.length > 0 && <p className="msg warn">Il reste {todo.length} ticket(s) payé(s) à acheter.</p>}
          <label>Argent compté dans la caisse (F)<input name="cash" type="number" inputMode="numeric" min={0} step={1} required /></label>
          <button disabled={busy}>Confirmer la fermeture</button>
        </form>
      )}
      <h2>Tickets à acheter ({todo.length})</h2>
      {todo.length === 0 && <p className="soft">Aucune commande en attente. La liste se met à jour toute seule.</p>}
      {todo.map((o) => <Buy key={o.id} o={o} act={act} busy={busy} userId={profile.id} />)}
      <h2 style={{ marginTop: "1.5rem" }}>Tickets à remettre ({ready.length})</h2>
      {ready.length === 0 && <p className="soft">Aucun ticket à remettre.</p>}
      {ready.map((o) => <Deliver key={o.id} o={o} act={act} busy={busy} />)}
    </>
  );
}

function Head({ o }: { o: Order }) {
  return <>
    <div className="row"><h3>{o.time} vers {o.to}</h3><span className="tag">{day(o.date)}</span></div>
    <p>{o.name}, <a href={`tel:+226${o.phone}`}>{o.phone}</a><br /><span className="soft small">{o.reference}</span></p>
  </>;
}

function Buy({ o, act, busy, userId }: { o: Order; act: Act; busy: boolean; userId: string }) {
  return (
    <form className="card grid" onSubmit={(e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      act(async () => {
        const pos = await getPosition();
        const photo = await uploadPhoto(f.get("photo") as File, userId);
        await call("confirm_ticket", { p_order: o.id, p_ticket: f.get("ticket"), p_seat: f.get("seat"), p_photo: photo, p_lat: pos.lat, p_lng: pos.lng });
      });
    }}>
      <div><Head o={o} /><p>À payer au guichet : <strong>{francs(o.price)}</strong></p></div>
      <div className="grid two">
        <label>Numéro du ticket<input name="ticket" required minLength={2} maxLength={40} autoComplete="off" /></label>
        <label>Place (si indiquée)<input name="seat" maxLength={10} autoComplete="off" /></label>
      </div>
      <label>Photo du ticket<input name="photo" type="file" accept="image/*" capture="environment" required /></label>
      <div className="row">
        <button disabled={busy}>Valider le ticket</button>
        <button type="button" className="danger" disabled={busy} onClick={() => {
          if (confirm(`Car de ${o.time} vers ${o.to} complet ? Toutes ses commandes en attente seront remboursées et le départ fermé.`)) act(() => call("mark_full", { p_order: o.id }));
        }}>Car complet</button>
      </div>
    </form>
  );
}

function Deliver({ o, act, busy }: { o: Order; act: Act; busy: boolean }) {
  return (
    <form className="card" onSubmit={(e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const code = new FormData(form).get("code");
      act(async () => {
        const r = await call<{ ok: boolean; message?: string }>("deliver_order", { p_order: o.id, p_code: code });
        if (!r.ok) throw new Error(r.message);
      }).then((ok) => { if (!ok) form.reset(); });
    }}>
      <Head o={o} />
      <p>Ticket <strong>{o.ticket_number}</strong>{o.seat && `, place ${o.seat}`}</p>
      {o.locked ? <p className="msg bad">Code bloqué après 5 erreurs. Appelez le superviseur.</p> : (
        <div className="row" style={{ alignItems: "end" }}>
          <label style={{ flex: 1 }}>Code donné par le voyageur<input name="code" required inputMode="numeric" pattern="[0-9]{6}" title="6 chiffres" maxLength={6} autoComplete="off" /></label>
          <button disabled={busy}>Remettre</button>
        </div>
      )}
    </form>
  );
}
