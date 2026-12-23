"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { call } from "@/lib/supabase";
import { day, francs, isoDay, message } from "@/lib/format";
import { savedTickets, STATUS, type Saved } from "@/lib/tickets";
import { Icon } from "./icons";
import Install from "./Install";
import Road from "./Road";
import Sheet from "./Sheet";

type Places = { companies: { id: string; name: string }[]; routes: { company_id: string; from: string; to: string }[] };
type Trip = { id: string; company: string; station: string; from: string; to: string; time: string; price: number; fee: number; blocked: string | null };

const PAYMENT_OPEN = !!process.env.NEXT_PUBLIC_PAYMENT_OPEN;
const LAST = "kodaticket.trajet";
const uniq = (list: string[]) => [...new Set(list)].sort();
const DAYS = [0, 1, 2, 3, 4, 5, 6, 7];

function picture(city: string, index: number) {
  const c = city.toLowerCase();
  for (const known of ["bobo", "ouaga", "banfora"]) if (c.includes(known)) return `/images/${known}.svg`;
  return index % 2 ? "/images/savane.svg" : "/images/village.svg";
}
/** « dans 2 h 10 » pour un départ du jour (le Burkina est à l'heure UTC). */
function countdown(date: string, time: string) {
  const min = Math.round((Date.parse(`${date}T${time}:00Z`) - Date.now()) / 60000);
  if (min <= 0 || min > 1440) return "";
  return min < 60 ? `dans ${min} min` : `dans ${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, "0")}` : ""}`;
}

export default function Home() {
  const router = useRouter();
  const [places, setPlaces] = useState<Places>();
  const [route, setRoute] = useState({ from: "", to: "" });
  const [company, setCompany] = useState("");
  const [offset, setOffset] = useState(0);
  const [trips, setTrips] = useState<Trip[]>();
  const [sheet, setSheet] = useState<"from" | "to" | Trip>();
  const [hello, setHello] = useState({ word: "Bienvenue", name: "", when: "" });
  const [ticket, setTicket] = useState<Saved>();
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const { from, to } = route;
  const untouched = useRef(true); // le voyageur n'a pas encore choisi de jour

  const start = useCallback(async () => {
    setError("");
    try {
      const p = await call<Places>("list_places");
      setPlaces(p);
      let last: { from?: string; to?: string } = {};
      try { last = JSON.parse(localStorage.getItem(LAST) ?? "{}") ?? {}; } catch { /* rien de mémorisé */ }
      const known = p.routes.find((r) => r.from === last.from && r.to === last.to) ?? p.routes[0];
      if (known) setRoute({ from: known.from, to: known.to });
    } catch (e) { setError(message(e)); }
  }, []);
  useEffect(() => {
    start();
    const h = new Date().getUTCHours(), saved = savedTickets(), name = saved[0]?.order.name ?? "";
    setHello({ word: h < 5 || h >= 18 ? "Bonsoir" : "Bonjour", name, when: h >= 5 && h < 12 ? "ce matin" : h >= 12 && h < 18 ? "cet après-midi" : "ce soir" });
    setTicket(saved.find((t) => ["paid", "confirmed"].includes(t.order.status) && t.order.date >= isoDay()));
  }, [start]);

  // Les départs se chargent seuls dès que le trajet change, puis se rafraîchissent.
  useEffect(() => {
    if (!from || !to) return;
    let current = true;
    setTrips(undefined);
    const load = () => call<Trip[]>("search_departures", { p_from: from, p_to: to, p_date: isoDay(offset), p_company: company || null })
      .then((t) => {
        if (!current) return;
        setError("");
        // Plus rien à vendre aujourd'hui : on montre demain plutôt qu'un écran vide.
        if (untouched.current && offset === 0 && !t.some((x) => !x.blocked)) { untouched.current = false; setOffset(1); return; }
        untouched.current = false; setTrips(t);
      }, (e) => { if (current) setError(message(e)); });
    load();
    const timer = setInterval(load, 60000);
    return () => { current = false; clearInterval(timer); };
  }, [from, to, offset, company]);

  const routes = useMemo(() => places?.routes ?? [], [places]);
  const choose = (next: { from: string; to: string }) => {
    setRoute(next); setCompany("");
    if (next.from && next.to) try { localStorage.setItem(LAST, JSON.stringify(next)); } catch { /* stockage refusé */ }
  };
  const pickFrom = (city: string) => {
    if (routes.some((r) => r.from === city && r.to === to)) { choose({ from: city, to }); setSheet(undefined); }
    else { choose({ from: city, to: "" }); setSheet("to"); }
  };
  const canSwap = routes.some((r) => r.from === to && r.to === from);
  const onRoute = (places?.companies ?? []).filter((c) => routes.some((r) => r.company_id === c.id && r.from === from && r.to === to));
  const colour = (name: string) => `c${Math.max(0, (places?.companies ?? []).findIndex((c) => c.name === name)) % 3}`;
  const date = isoDay(offset);
  const open = trips?.filter((t) => !t.blocked) ?? [];
  const closed = trips?.filter((t) => t.blocked && t.blocked !== "Trop tard") ?? [];
  const ideas = [...new Map(routes.map((r) => [`${r.from}|${r.to}`, r])).values()].filter((r) => r.from !== from || r.to !== to).slice(0, 6);
  const trip = typeof sheet === "object" ? sheet : undefined;

  async function book(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setFormError("");
    try {
      const token = await call<string>("create_order", { p_schedule: trip!.id, p_date: date, p_name: f.get("name"), p_phone: f.get("phone") });
      router.push(`/commande/${token}`);
    } catch (e) { setFormError(message(e)); setBusy(false); }
  }

  if (places && routes.length === 0) return (
    <div className="empty"><Road /><h1>Les premiers départs arrivent bientôt</h1><p className="soft">Aucune compagnie n’est encore en vente. Revenez dans quelques jours.</p><Install /></div>
  );

  return (
    <div className="home">
      <div className="left">
        <p className="hello">{hello.word}{hello.name && ` ${hello.name.split(" ")[0]}`}</p>
        <h1>On part où <em>{offset ? "bientôt" : hello.when} ?</em></h1>

        {ticket && (
          <Link className="mine" href={`/commande/${ticket.token}`}>
            <Icon name="ticket" /><span><strong>{ticket.order.from} – {ticket.order.to}</strong>{day(ticket.order.date)} à {ticket.order.time}, {STATUS[ticket.order.status][0].toLowerCase()}</span><Icon name="arrow" />
          </Link>
        )}

        <div className="picker">
          <button onClick={() => setSheet("from")} disabled={!places}><span>De</span><strong>{from || "Départ"}</strong></button>
          <button className="round swap" aria-label="Inverser le trajet" disabled={!canSwap} onClick={() => choose({ from: to, to: from })}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.400" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9h15l-4-4M20 15H5l4 4" /></svg></button>
          <button onClick={() => setSheet("to")} disabled={!from}><span>À</span><strong>{to || "Destination"}</strong></button>
        </div>

        <div className="chips" role="group" aria-label="Jour du départ">{DAYS.map((d) => (
          <button key={d} aria-pressed={offset === d} onClick={() => { untouched.current = false; setOffset(d); }} suppressHydrationWarning>{d === 0 ? "Aujourd’hui" : d === 1 ? "Demain" : day(isoDay(d))}</button>
        ))}</div>
        {onRoute.length > 1 && <div className="chips" role="group" aria-label="Compagnie">
          <button aria-pressed={!company} onClick={() => setCompany("")}>Toutes</button>
          {onRoute.map((c) => <button key={c.id} aria-pressed={company === c.id} onClick={() => setCompany(c.id)}>{c.name}</button>)}
        </div>}
      </div>

      <section className="right" aria-live="polite">
        {error && <div className="msg bad" role="alert"><p>{error}</p><button className="alt" onClick={() => { if (places) setRoute({ ...route }); start(); }}>Réessayer</button></div>}
        {(!places || (from && to && !trips)) && !error && <div role="status" aria-label="Chargement des départs">{[1, 2, 3].map((i) => <div key={i} className="dep skeleton" />)}</div>}
        {trips && <>
          <h2>{open.length ? (offset ? `Départs, ${day(date)}` : "Prochains départs") : offset ? "Aucun départ ce jour-là" : "Plus de départ aujourd’hui"}</h2>
          {!open.length && <div className="none"><p className="soft">{closed.some((t) => t.blocked === "Agent absent") ? "Notre agent n’est pas encore à la gare. Vous pouvez réserver pour un autre jour." : "Essayez un autre jour."}</p>
            {offset < 7 && <button onClick={() => setOffset(offset + 1)}>Voir {offset ? "le jour suivant" : "demain"}</button>}</div>}
          {open.map((t, i) => (
            <button key={t.id} className={`dep ${colour(t.company)}`} style={{ animationDelay: `${Math.min(i, 6) * 45}ms` }} onClick={() => { setFormError(""); setSheet(t); }}>
              <span className="time">{t.time}</span><span className="price">{francs(t.price)}</span>
              <span className="who">{t.company}</span><span className="in">{offset ? t.station : countdown(date, t.time) || t.station}</span>
            </button>
          ))}
          {closed.length > 0 && <details className="closed"><summary>{closed.length} départ{closed.length > 1 ? "s" : ""} indisponible{closed.length > 1 ? "s" : ""}</summary>
            {closed.map((t) => <div key={t.id} className="row"><span><strong>{t.time}</strong> {t.company}</span><span className="tag">{t.blocked}</span></div>)}</details>}
        </>}
      </section>

      <div className="more">
        <Install />
        {ideas.length > 0 && <section><h2>Et si on allait ailleurs ?</h2>
          <div className="cities">{ideas.map((r, i) => (
            <button key={`${r.from}${r.to}`} className="city" onClick={() => { choose({ from: r.from, to: r.to }); scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }}>
              <img src={picture(r.to, i)} alt="" width={600} height={400} loading="lazy" /><span><strong>{r.to}</strong>depuis {r.from}</span>
            </button>))}</div></section>}
        <section><h2>Zéro file d’attente</h2>
          <ol className="steps">
            <li><Icon name="phone" /><p><strong>Vous réservez</strong>depuis votre téléphone.</p></li>
            <li><Icon name="bus" /><p><strong>Notre agent achète</strong>votre ticket au guichet.</p></li>
            <li><Icon name="ticket" /><p><strong>Vous montez</strong>avec votre code de retrait.</p></li>
            <li><Icon name="refund" /><p><strong>Car complet ?</strong>Remboursé, frais compris.</p></li>
          </ol></section>
      </div>

      {(sheet === "from" || sheet === "to") && (
        <Sheet key={sheet} title={sheet === "from" ? "Vous partez d’où ?" : "Vous allez où ?"} onClose={() => setSheet(undefined)}>
          <div className="towns">{(sheet === "from" ? uniq(routes.map((r) => r.from)) : uniq(routes.filter((r) => r.from === from).map((r) => r.to))).map((c, i) => (
            <button key={c} aria-pressed={c === (sheet === "from" ? from : to)} onClick={() => { if (sheet === "from") pickFrom(c); else { choose({ from, to: c }); setSheet(undefined); } }}>
              <img src={picture(c, i)} alt="" width={60} height={60} />{c}</button>
          ))}</div>
        </Sheet>
      )}
      {trip && (
        <Sheet title={`${trip.time}, ${trip.company}`} onClose={() => setSheet(undefined)}>
          <p className="soft">{trip.from} – {trip.to}, {day(date)}<br />Départ : {trip.station}</p>
          <form className="grid" onSubmit={book}>
            <label>Nom complet du voyageur<input name="name" required minLength={3} maxLength={80} autoComplete="name" defaultValue={hello.name} /></label>
            <label>Téléphone<input name="phone" type="tel" required inputMode="tel" autoComplete="tel" placeholder="70 00 00 00" /></label>
            <dl>
              <dt>Ticket</dt><dd>{francs(trip.price)}</dd><dt>Service</dt><dd>{francs(trip.fee)}</dd>
              <dt className="total">Total</dt><dd className="total">{francs(trip.price + trip.fee)}</dd>
            </dl>
            {formError && <p className="msg bad" role="alert">{formError}</p>}
            {PAYMENT_OPEN
              ? <><button className="big" disabled={busy}>{busy ? "Réservation…" : "Réserver ma place"}</button><p className="soft small">Car complet ? Vous êtes remboursé du total, frais compris.</p></>
              : <><button className="big" disabled>Bientôt disponible</button><p className="soft small">Le paiement en ligne n’est pas encore ouvert. Les horaires et les prix sont déjà à jour.</p></>}
          </form>
        </Sheet>
      )}
    </div>
  );
}
