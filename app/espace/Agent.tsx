"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/app/icons";
import Sheet from "@/app/Sheet";
import { getPosition, uploadPhoto } from "@/lib/device";
import { clock, day, francs, isoDay } from "@/lib/format";
import { call } from "@/lib/supabase";
import { useLive } from "@/lib/useLive";
import Shell, { usePlace, type Account } from "./console/Shell";
import { Empty, Form, initials, Loading, matches, plural, Search, Tag, useUi, type Live } from "./console/ui";

type Day = { status: "pending" | "open" | "rejected" | "closed"; opened_at: string; closed_at: string | null; distance_m: number; accuracy_m: number; spent: number; tickets: number };
type Order = { id: string; schedule_id: string; reference: string; status: "paid" | "confirmed" | "delivered"; name: string; phone: string; to: string; date: string; time: string; price: number; paid_at: string; delivered_at: string | null; ticket_number: string | null; seat: string | null; locked: boolean };
type Data = { day: Day | null; orders: Order[] };
const KEYS = ["acheter", "remettre", "remis"] as const;

const hour = (iso: string) => clock(iso).split(/[,à]\s*/).pop();
/** Temps restant avant le départ (le Burkina est à l'heure UTC). */
function left(o: Order) {
  const min = Math.round((Date.parse(`${o.date}T${o.time}:00Z`) - Date.now()) / 60000);
  if (min < 0) return { text: "Déjà parti", kind: "bad" };
  if (min < 60) return { text: `Dans ${min} min`, kind: "bad" };
  if (min < 1440 && o.date === isoDay()) return { text: `Dans ${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`, kind: min < 180 ? "warn" : "" };
  return { text: day(o.date), kind: "" };
}

export default function Agent(account: Account) {
  const live = useLive<Data>("agent_dashboard");
  const { section } = usePlace(KEYS);
  const open = live.data?.day?.status === "open";
  const of = (status: Order["status"]) => live.data?.orders.filter((o) => o.status === status) ?? [];
  const buy = of("paid"), give = of("confirmed");
  const sections = open ? [
    { key: "acheter", label: "À acheter", icon: "ticket" as const, count: buy.length },
    { key: "remettre", label: "À remettre", icon: "users" as const, count: give.length },
    { key: "remis", label: "Remis", icon: "check" as const }] : [];

  return (
    <Shell account={account} role="Agent" sections={sections} current={section} offline={!!live.error && !live.data} bottom>
      {!live.data ? <Loading error={live.error} /> : !open ? <Start live={live} account={account} /> : <>
        <Status live={live} day={live.data.day!} waiting={buy.length} toGive={give.length} />
        <Bell orders={buy} />
        {section === "acheter" ? <Buy live={live} orders={buy} userId={account.profile.id} /> : section === "remettre" ? <Give live={live} orders={give} /> : <Given orders={of("delivered")} />}
      </>}
    </Shell>
  );
}

/** Prévient l'agent quand une nouvelle commande arrive. */
function Bell({ orders }: { orders: Order[] }) {
  const known = useRef<Set<string>>(undefined);
  const { notify } = useUi();
  useEffect(() => {
    const fresh = known.current ? orders.filter((o) => !known.current!.has(o.id)) : [];
    known.current = new Set(orders.map((o) => o.id));
    if (!fresh.length) return;
    notify(fresh.length > 1 ? `${fresh.length} nouveaux tickets à acheter` : `Nouveau ticket à acheter : ${fresh[0].time} vers ${fresh[0].to}`);
    navigator.vibrate?.([200, 100, 200]);
  }, [orders, notify]);
  return null;
}

function Start({ live, account: { profile } }: { live: Live<Data>; account: Account }) {
  const d = live.data!.day;
  if (d?.status === "pending") return (
    <section className="start"><span className="pulse"><Icon name="clock" size={34} /></span><h2>Votre superviseur vérifie</h2>
      <p>Vous êtes à <strong>{d.distance_m.toLocaleString("fr-FR")} m</strong> de la gare{d.accuracy_m > 200 && ", avec une position trop imprécise"}. Les commandes s’afficheront ici dès son accord.</p>
      <small>Envoyé à {hour(d.opened_at)}. Cette page se met à jour toute seule.</small></section>
  );
  return (
    <>
      {d?.status === "rejected" && <p className="msg bad" role="alert"><strong>Ouverture refusée.</strong> Rendez-vous à la gare, puis recommencez.</p>}
      <section className="start"><span className="pulse"><Icon name="map" size={34} /></span>
        <h2>{profile.station}</h2><p>{profile.company}, {profile.city}</p>
        {live.error && <p className="msg bad" role="alert">{live.error}</p>}
        <button className="go" disabled={live.busy} onClick={() => live.act(async () => { const p = await getPosition(); await call("open_day", { p_lat: p.lat, p_lng: p.lng, p_accuracy: p.accuracy }); })}>{live.busy ? "Recherche de votre position…" : "Ouvrir ma journée"}</button>
        <small>Faites-le une fois arrivé à la gare. Votre position est envoyée à l’ouverture, à chaque ticket acheté et à la fermeture. Votre superviseur la consulte.</small></section>
      {d?.status === "closed" && <section className="panel recap"><h2>Dernière journée</h2><p className="soft">{clock(d.opened_at)} – {hour(d.closed_at!)}</p>
        <dl><dt>Tickets achetés</dt><dd>{d.tickets}</dd><dt>Dépensé au guichet</dt><dd>{francs(d.spent)}</dd></dl></section>}
    </>
  );
}

function Status({ live, day: d, waiting, toGive }: { live: Live<Data>; day: Day; waiting: number; toGive: number }) {
  const { notify, confirm } = useUi();
  const old = d.opened_at.slice(0, 10) !== isoDay();
  const rest = [waiting && `${plural(waiting, "ticket")} à acheter`, toGive && `${plural(toGive, "ticket")} à remettre`].filter(Boolean).join(" et ");
  return (
    <>
      {live.error && !document.querySelector("dialog[open]") && <p className="msg bad" role="alert">{live.error}</p>}
      {old && <p className="msg warn"><strong>Cette journée date d’hier ou avant.</strong> Fermez-la, puis ouvrez celle d’aujourd’hui. En attendant, la gare ne prend pas de commande du jour.</p>}
      <section className="shift"><p><span>En service depuis</span><strong>{old ? clock(d.opened_at) : hour(d.opened_at)}</strong></p><p><span>Achetés</span><strong>{d.tickets}</strong></p><p><span>Dépensé</span><strong>{francs(d.spent)}</strong></p>
        <button disabled={live.busy} onClick={() => confirm({ title: "Fermer ma journée ?", text: `${rest ? `Il reste ${rest}. ` : ""}Votre position sera envoyée et la gare ne prendra plus de commande pour aujourd’hui.`, label: "Fermer ma journée",
          run: () => live.act(async () => { const p = await getPosition(); await call("close_day", { p_lat: p.lat, p_lng: p.lng }); }).then((ok) => ok && notify("Journée fermée")) })}>{live.busy ? "Envoi…" : "Fermer ma journée"}</button></section>
    </>
  );
}

function Buy({ live, orders, userId }: { live: Live<Data>; orders: Order[]; userId: string }) {
  const [open, setOpen] = useState<string>();
  const { notify, confirm } = useUi();
  const order = orders.find((o) => o.id === open);
  const cars = [...orders.reduce((m, o) => { const k = `${o.date}|${o.schedule_id}`; return m.set(k, [...(m.get(k) ?? []), o]); }, new Map<string, Order[]>())];
  if (!orders.length) return <section className="panel"><Empty icon="check" title="Tout est acheté">Les nouvelles commandes arrivent ici toutes seules.</Empty></section>;
  return (
    <>
      {cars.map(([key, list]) => { const [o] = list, rest = left(o); return (
        <section key={key} className="panel car">
          <header><strong className="time">{o.time}</strong><div><h2>{o.to}</h2><p className="soft">{plural(list.length, "ticket")}, {francs(list.reduce((n, x) => n + x.price, 0))} au guichet</p></div><Tag kind={rest.kind}>{rest.text}</Tag></header>
          <ul className="lines">{list.map((x) => <li key={x.id}><span className="avatar" aria-hidden="true">{initials(x.name)}</span><p><strong>{x.name}</strong><span>{x.reference}</span><span>Payé à {hour(x.paid_at)}</span></p>
            <button onClick={() => { live.clear(); setOpen(x.id); }} aria-label={`Acheter le ticket de ${x.name}`}>Acheter</button></li>)}</ul>
          <button className="quiet full" disabled={live.busy} onClick={() => confirm({ title: "Ce car est complet ?", text: `${day(o.date)}, départ de ${o.time} vers ${o.to}. ${list.length > 1 ? `Les ${list.length} commandes en attente seront remboursées` : "La commande en attente sera remboursée"} et le départ sera fermé à la vente.`, label: "Oui, car complet",
            run: () => live.act(() => call("mark_full", { p_order: o.id })).then((ok) => ok && notify("Départ fermé, remboursement demandé")) })}>Signaler un car complet</button>
        </section>); })}
      {order && <Sheet title="Acheter le ticket" onClose={() => setOpen(undefined)}>
        <div className="ask"><span>Demandez au guichet</span><strong>{order.time} vers {order.to}</strong><p>{day(order.date)}, au nom de {order.name}</p><b>{francs(order.price)}</b></div>
        <Form live={live} label="Valider le ticket" submit={(f) => live.act(async () => {
          const pos = await getPosition(), photo = await uploadPhoto(f.get("photo") as File, userId);
          await call("confirm_ticket", { p_order: order.id, p_ticket: f.get("ticket"), p_seat: f.get("seat"), p_photo: photo, p_lat: pos.lat, p_lng: pos.lng });
        }).then((ok) => { if (ok) { setOpen(undefined); notify(`Ticket de ${order.name} validé`); } })}>
          <div className="pair"><label>Numéro du ticket<input name="ticket" required minLength={2} maxLength={40} autoComplete="off" /></label><label>Place (si indiquée)<input name="seat" maxLength={10} autoComplete="off" /></label></div>
          <Shot />
        </Form>
      </Sheet>}
    </>
  );
}

/** Photo du ticket avec aperçu, pour vérifier qu'elle est lisible avant l'envoi. */
function Shot() {
  const [url, setUrl] = useState("");
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  return (
    <label className={`shot ${url ? "has" : ""}`}>{url ? <img src={url} alt="Aperçu de la photo du ticket" /> : <Icon name="camera" size={30} />}<span>{url ? "Reprendre la photo" : "Photographier le ticket"}</span>
      <input name="photo" type="file" accept="image/*" capture="environment" required onChange={(e) => { const file = e.target.files?.[0]; setUrl(file ? URL.createObjectURL(file) : ""); }} /></label>
  );
}

function Give({ live, orders }: { live: Live<Data>; orders: Order[] }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string>();
  const { notify } = useUi();
  const rows = orders.filter((o) => matches(query, o.name, o.reference, o.phone, o.ticket_number, o.to));
  const order = orders.find((o) => o.id === open);
  return (
    <>
      {orders.length > 0 && <Search value={query} onChange={setQuery} label="Nom, téléphone ou référence" />}
      <section className="panel">{rows.length === 0 ? <Empty icon="users" title={orders.length ? "Aucun voyageur ne correspond" : "Aucun ticket à remettre"}>{orders.length ? "Vérifiez le nom ou la référence." : "Les tickets achetés attendent ici leur voyageur."}</Empty> : <ul className="lines">{rows.map((o) => (
        <li key={o.id}><span className="avatar" aria-hidden="true">{initials(o.name)}</span><p><strong>{o.name}</strong><span>{o.time} vers {o.to}, {left(o).text.toLowerCase()}</span><span>Ticket {o.ticket_number}{o.seat && `, place ${o.seat}`}</span></p>
          {o.locked ? <Tag kind="bad">Code bloqué</Tag> : <button onClick={() => { live.clear(); setOpen(o.id); }} aria-label={`Remettre le ticket de ${o.name}`}>Remettre</button>}</li>))}</ul>}</section>
      {order && <Sheet title={order.name} onClose={() => setOpen(undefined)}>
        <div className="ask"><span>Ticket à remettre</span><strong>{order.ticket_number}{order.seat && `, place ${order.seat}`}</strong><p>{order.time} vers {order.to}, {day(order.date)}</p></div>
        {order.locked ? <p className="msg bad" role="alert">Code bloqué après 5 erreurs. Appelez votre superviseur.</p> : (
          <Form live={live} label="Remettre le ticket" submit={(f) => live.act(async () => {
            const r = await call<{ ok: boolean; message?: string }>("deliver_order", { p_order: order.id, p_code: f.get("code") });
            if (!r.ok) throw new Error(r.message);
          }).then((ok) => { if (ok) { setOpen(undefined); notify(`Ticket remis à ${order.name}`); } })}>
            <label>Code donné par le voyageur<input className="digits" name="code" required inputMode="numeric" pattern="[0-9]{6}" title="6 chiffres" maxLength={6} autoComplete="off" /></label>
          </Form>)}
        <a className="mapline" href={`tel:+226${order.phone}`}><Icon name="phone" size={18} />Appeler le {order.phone}</a>
      </Sheet>}
    </>
  );
}

function Given({ orders }: { orders: Order[] }) {
  const rows = [...orders].sort((a, b) => b.delivered_at!.localeCompare(a.delivered_at!));
  return <section className="panel">{rows.length === 0 ? <Empty icon="ticket" title="Aucun ticket remis pour le moment">Ceux que vous remettez aujourd’hui s’affichent ici.</Empty> : <ul className="lines">{rows.map((o) => (
    <li key={o.id}><i className="dot good" /><p><strong>{o.name}</strong><span>{o.time} vers {o.to}, ticket {o.ticket_number}</span></p><p className="end"><strong>{hour(o.delivered_at!)}</strong></p></li>))}</ul>}</section>;
}
