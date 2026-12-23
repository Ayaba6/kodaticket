"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { call } from "@/lib/supabase";
import { day, francs, isoDay, message } from "@/lib/format";

type Places = { companies: { id: string; name: string }[]; routes: { company_id: string; from: string; to: string }[] };
type Trip = { id: string; company: string; station: string; from: string; to: string; time: string; price: number; fee: number; blocked: string | null };

const uniq = (list: string[]) => [...new Set(list)].sort();

export default function Home() {
  const router = useRouter();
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

  const routes = useMemo(() => (places?.routes ?? []).filter((r) => !company || r.company_id === company), [places, company]);
  const cities = uniq(routes.map((r) => r.from));
  const destinations = uniq(routes.filter((r) => r.from === from).map((r) => r.to));
  const reset = () => { setTrips(undefined); setChosen(undefined); setError(""); };

  async function run(action: () => Promise<void>) {
    setBusy(true); setError("");
    try { await action(); } catch (e) { setError(message(e)); }
    setBusy(false);
  }

  const search = (e: React.FormEvent) => {
    e.preventDefault(); reset();
    run(async () => setTrips(await call<Trip[]>("search_departures", { p_from: from, p_to: to, p_date: date, p_company: company || null })));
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
    <>
      <h1>Votre ticket de car, sans faire la queue</h1>
      <p className="soft">Payez ici. Notre agent achète votre ticket au guichet et vous le remet à la gare.</p>

      <form className="card grid two" onSubmit={search}>
        <label>Compagnie
          <select value={company} onChange={(e) => { setCompany(e.target.value); setFrom(""); setTo(""); reset(); }}>
            <option value="">Toutes les compagnies</option>
            {places?.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>Date
          <input type="date" required value={date} min={isoDay()} max={isoDay(7)} onChange={(e) => { setDate(e.target.value); reset(); }} suppressHydrationWarning />
        </label>
        <label>Départ
          <select required value={from} onChange={(e) => { setFrom(e.target.value); setTo(""); reset(); }}>
            <option value="">Choisir la ville</option>
            {cities.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label>Destination
          <select required value={to} disabled={!from} onChange={(e) => { setTo(e.target.value); reset(); }}>
            <option value="">Choisir la ville</option>
            {destinations.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <button disabled={busy || !places}>Voir les départs</button>
      </form>

      {error && <p className="msg bad" role="alert">{error}</p>}

      {trips && !chosen && (
        <section>
          <h2>{from} – {to}, {day(date)}</h2>
          {trips.length === 0 && <p>Aucun départ sur ce trajet.</p>}
          {trips.map((t) => (
            <button key={t.id} className="trip" disabled={!!t.blocked} onClick={() => setChosen(t)}>
              <span className="time">{t.time}</span>
              <span>{t.company}<br /><span className="soft small">{t.station}</span></span>
              <span className="price">{francs(t.price)}<br />
                <span className="soft small">{t.blocked ?? `+ ${francs(t.fee)} de service`}</span></span>
            </button>
          ))}
        </section>
      )}

      {chosen && (
        <form className="card" onSubmit={book}>
          <div className="row"><h2>{chosen.time}, {chosen.company}</h2>
            <button type="button" className="alt" onClick={() => setChosen(undefined)}>Changer</button></div>
          <dl>
            <dt>Trajet</dt><dd>{chosen.from} – {chosen.to}</dd>
            <dt>Date</dt><dd>{day(date)}</dd>
            <dt>Ticket</dt><dd>{francs(chosen.price)}</dd>
            <dt>Frais de service</dt><dd>{francs(chosen.fee)}</dd>
            <dt>Total</dt><dd>{francs(chosen.price + chosen.fee)}</dd>
          </dl>
          <div className="grid stub">
            <label>Nom complet du voyageur<input name="name" required minLength={3} maxLength={80} autoComplete="name" /></label>
            <label>Téléphone<input name="phone" type="tel" required inputMode="tel" autoComplete="tel" placeholder="70 00 00 00" /></label>
            <p className="soft small">Si le car est complet, vous êtes remboursé du total, frais de service compris.</p>
            <button disabled={busy}>Continuer vers le paiement</button>
          </div>
        </form>
      )}
    </>
  );
}
