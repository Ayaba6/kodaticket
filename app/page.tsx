"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { call } from "@/lib/supabase";
import { day, francs, isoDay, message } from "@/lib/format";
import { Icon } from "./icons";
import Install from "./Install";

type Places = { companies: { id: string; name: string }[]; routes: { company_id: string; from: string; to: string }[] };
type Trip = { id: string; company: string; station: string; from: string; to: string; time: string; price: number; fee: number; blocked: string | null };

const PAYMENT_OPEN = !!process.env.NEXT_PUBLIC_PAYMENT_OPEN;
const uniq = (list: string[]) => [...new Set(list)].sort();
// Une image par ville connue, sinon un paysage différent à chaque carte.
const sum = (s: string) => [...s].reduce((n, c) => n + c.charCodeAt(0), 0);
function picture(city: string, index: number) {
  const c = city.toLowerCase();
  for (const known of ["bobo", "ouaga", "banfora"]) if (c.includes(known)) return `/images/${known}.svg`;
  return index % 2 ? "/images/savane.svg" : "/images/village.svg";
}
const Badge = ({ name }: { name: string }) => (
  <span className={`badge b${sum(name) % 3}`} aria-hidden="true">{name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}</span>
);

export default function Home() {
  const router = useRouter();
  const results = useRef<HTMLDivElement>(null);
  const [places, setPlaces] = useState<Places>();
  const [company, setCompany] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [date, setDate] = useState("");
  const [trips, setTrips] = useState<Trip[]>();
  const [chosen, setChosen] = useState<Trip>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setDate(isoDay());
    call<Places>("list_places").then(setPlaces).catch((e) => setError(message(e)));
  }, []);
  useEffect(() => {
    if (trips || chosen) results.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [trips, chosen]);

  const routes = useMemo(() => (places?.routes ?? []).filter((r) => !company || r.company_id === company), [places, company]);
  const cities = uniq(routes.map((r) => r.from));
  const destinations = uniq(routes.filter((r) => r.from === from).map((r) => r.to));
  const popular = [...new Map((places?.routes ?? []).map((r) => [`${r.from}|${r.to}`, r])).values()].slice(0, 6);
  const reset = () => { setTrips(undefined); setChosen(undefined); setError(""); };

  async function run(action: () => Promise<void>) {
    setBusy(true); setError("");
    try { await action(); } catch (e) { setError(message(e)); }
    setBusy(false);
  }
  const find = (a: string, b: string, c: string) => {
    reset();
    run(async () => setTrips(await call<Trip[]>("search_departures", { p_from: a, p_to: b, p_date: date, p_company: c || null })));
  };
  const book = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    run(async () => {
      const token = await call<string>("create_order", { p_schedule: chosen!.id, p_date: date, p_name: f.get("name"), p_phone: f.get("phone") });
      router.push(`/commande/${token}`);
    });
  };

  return (
    <div className="home">
      <section className="hero">
        <picture><source media="(max-width: 719px)" srcSet="/images/hero-mobile.svg" /><img className="scene" src="/images/hero.svg" alt="" /></picture>
        <img className="bus" src="/images/bus.svg" alt="" width={460} height={208} />
        <div className="wrap"><h1>Votre ticket de car, sans faire la queue</h1>
          <p>Réservez ici. Notre agent l’achète au guichet et vous le remet à la gare.</p></div>
      </section>

      <div className="wrap">
        <form className="card search" onSubmit={(e) => { e.preventDefault(); find(from, to, company); }}>
          <label>Départ
            <select required value={from} onChange={(e) => { setFrom(e.target.value); setTo(""); reset(); }}>
              <option value="">Choisir la ville</option>{cities.map((c) => <option key={c}>{c}</option>)}
            </select></label>
          <label>Destination
            <select required value={to} disabled={!from} onChange={(e) => { setTo(e.target.value); reset(); }}>
              <option value="">Choisir la ville</option>{destinations.map((c) => <option key={c}>{c}</option>)}
            </select></label>
          <label>Date
            <input type="date" required value={date} min={isoDay()} max={isoDay(7)} onChange={(e) => { setDate(e.target.value); reset(); }} suppressHydrationWarning /></label>
          <label>Compagnie
            <select value={company} onChange={(e) => { setCompany(e.target.value); setFrom(""); setTo(""); reset(); }}>
              <option value="">Toutes</option>{places?.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select></label>
          <button disabled={busy || !places}><Icon name="search" />Voir les départs</button>
        </form>

        <div ref={results} className="results">
          {error && <p className="msg bad" role="alert">{error}</p>}
          {busy && !trips && !chosen && <div aria-label="Recherche en cours" role="status">{[1, 2, 3].map((i) => <div key={i} className="trip skeleton" />)}</div>}
          {trips && !chosen && (
            <section>
              <h2>{from} – {to}, {day(date)}</h2>
              {trips.length === 0 && <p>Aucun départ sur ce trajet. Essayez une autre date ou une autre compagnie.</p>}
              {trips.map((t) => (
                <button key={t.id} className="trip" disabled={!!t.blocked} onClick={() => setChosen(t)}>
                  <Badge name={t.company} />
                  <span className="time">{t.time}</span>
                  <span className="who">{t.company}<br /><span className="soft small">{t.station}</span></span>
                  <span className="price">{francs(t.price)}<br />{t.blocked ? <span className="tag">{t.blocked}</span> : <span className="soft small">+ {francs(t.fee)} de service</span>}</span>
                </button>
              ))}
            </section>
          )}
          {chosen && (
            <form className="card" onSubmit={book}>
              <div className="row"><div className="row"><Badge name={chosen.company} /><h2 style={{ margin: 0 }}>{chosen.time}, {chosen.company}</h2></div>
                <button type="button" className="alt" onClick={() => setChosen(undefined)}>Changer</button></div>
              <dl style={{ marginTop: "1rem" }}>
                <dt>Trajet</dt><dd>{chosen.from} – {chosen.to}</dd>
                <dt>Date</dt><dd>{day(date)}</dd>
                <dt>Ticket</dt><dd>{francs(chosen.price)}</dd>
                <dt>Frais de service</dt><dd>{francs(chosen.fee)}</dd>
                <dt className="total">Total</dt><dd className="total">{francs(chosen.price + chosen.fee)}</dd>
              </dl>
              <div className="grid stub">
                <label>Nom complet du voyageur<input name="name" required minLength={3} maxLength={80} autoComplete="name" /></label>
                <label>Téléphone<input name="phone" type="tel" required inputMode="tel" autoComplete="tel" placeholder="70 00 00 00" /></label>
                {PAYMENT_OPEN
                  ? <><p className="soft small">Si le car est complet, vous êtes remboursé du total, frais de service compris.</p><button disabled={busy}>Continuer vers le paiement</button></>
                  : <><p className="msg warn">Le paiement en ligne n’est pas encore ouvert. Vous pouvez déjà consulter les horaires et les prix.</p><button disabled>Bientôt disponible</button></>}
              </div>
            </form>
          )}
        </div>

        <Install />

        {popular.length > 0 && (
          <section className="block">
            <h2>Où partez-vous ?</h2>
            <div className="cities">{popular.map((r, i) => (
              <button key={`${r.from}${r.to}`} className="city" onClick={() => { setCompany(""); setFrom(r.from); setTo(r.to); find(r.from, r.to, ""); }}>
                <img src={picture(r.to, i)} alt="" width={600} height={400} loading="lazy" />
                <span><strong>{r.to}</strong>depuis {r.from}</span>
              </button>
            ))}</div>
          </section>
        )}

        <section className="block">
          <h2>Comment ça marche</h2>
          <ol className="steps">
            <li><Icon name="phone" size={28} /><h3>Vous réservez</h3><p>Compagnie, destination, heure : tout se fait depuis votre téléphone.</p></li>
            <li><Icon name="bus" size={28} /><h3>Notre agent achète</h3><p>Présent à la gare, il prend votre ticket au guichet et vous le confirme.</p></li>
            <li><Icon name="ticket" size={28} /><h3>Vous récupérez</h3><p>Donnez votre code à l’agent, prenez votre ticket et montez.</p></li>
          </ol>
        </section>

        <section className="block trust">
          <div><Icon name="refund" /><p><strong>Car complet ? Remboursé.</strong> Le total vous est rendu, frais de service compris.</p></div>
          <div><Icon name="shield" /><p><strong>Votre code reste secret.</strong> Kodaticket ne demande jamais votre code mobile money.</p></div>
          <div><Icon name="offline" /><p><strong>Même sans réseau.</strong> Vos tickets restent lisibles sur ce téléphone.</p></div>
        </section>
      </div>

      <footer className="foot"><div className="wrap row">
        <span><img src="/images/logo.svg" alt="" width={60} height={32} />Kodaticket, Burkina Faso</span>
        <Link href="/espace">Compagnies et gares : accéder à votre espace</Link>
      </div></footer>
    </div>
  );
}
