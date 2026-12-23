"use client";
import { call } from "@/lib/supabase";
import { day, francs, isoDay } from "@/lib/format";
import { useLive } from "@/lib/useLive";

type Station = { id: string; city: string; name: string; open: boolean; tickets: number; sales: number; commission: number };
type Schedule = { id: string; from: string; station: string; to: string; time: string; price: number; active: boolean; closed: string[] };
type Order = { id: string; reference: string; status: string; name: string; from: string; to: string; date: string; time: string; price: number; ticket_number: string | null; seat: string | null };
type Data = { stations: Station[]; schedules: Schedule[]; orders: Order[] };
const STATUS: Record<string, [string, string]> = { paid: ["À acheter", "warn"], confirmed: ["Acheté", "good"], delivered: ["Remis", ""] };

export default function Partner() {
  const { data, error, busy, act } = useLive<Data>("partner_dashboard", 20000);
  if (!data) return <p>{error || "Chargement…"}</p>;
  const sum = (k: "tickets" | "sales" | "commission") => data.stations.reduce((n, s) => n + s[k], 0);

  return (
    <>
      {error && <p className="msg bad" role="alert">{error}</p>}
      <div className="card row">
        <div><span className="soft small">Tickets vendus ce mois</span><div className="figure">{sum("tickets")}</div></div>
        <div><span className="soft small">Ventes au guichet</span><div className="figure">{francs(sum("sales"))}</div></div>
        <div><span className="soft small">Commission Kodaticket</span><div className="figure">{francs(sum("commission"))}</div></div>
      </div>

      <section className="card">
        <h2>Gares, ce mois</h2>
        <div className="scroll"><table>
          <thead><tr><th>Gare</th><th>Agent Kodaticket</th><th>Tickets</th><th>Ventes</th><th>Commission</th></tr></thead>
          <tbody>{data.stations.map((s) => (
            <tr key={s.id}><td>{s.city}, {s.name}</td><td><span className={`tag ${s.open ? "good" : ""}`}>{s.open ? "Présent" : "Absent"}</span></td>
              <td>{s.tickets}</td><td>{francs(s.sales)}</td><td>{francs(s.commission)}</td></tr>
          ))}</tbody>
        </table></div>
      </section>

      <section className="card">
        <h2>Horaires et prix</h2>
        <div className="scroll"><table>
          <thead><tr><th>Trajet</th><th>Heure</th><th>Prix du ticket (F)</th><th>En vente</th><th></th><th>Fermer un départ</th></tr></thead>
          <tbody>{data.schedules.map((s) => {
            const id = `p-${s.id}`;
            return (
              <tr key={`${s.id}-${s.price}-${s.active}`}>
                <td>{s.from} – {s.to}<br /><span className="soft">{s.station}</span></td><td>{s.time}</td>
                <td><input form={id} name="price" type="number" min={1} defaultValue={s.price} aria-label="Prix du ticket" required /></td>
                <td><input form={id} name="active" type="checkbox" defaultChecked={s.active} aria-label="En vente" style={{ minWidth: 0, width: 22, minHeight: 22 }} /></td>
                <td><form id={id} onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  act(() => call("partner_update_schedule", { p_id: s.id, p_price: Number(f.get("price")), p_active: f.get("active") === "on" }));
                }}><button className="alt" disabled={busy}>Enregistrer</button></form></td>
                <td>
                  <form className="row" style={{ flexWrap: "nowrap" }} onSubmit={(e) => {
                    e.preventDefault();
                    const date = new FormData(e.currentTarget).get("date");
                    act(() => call("partner_set_departure", { p_schedule: s.id, p_date: date, p_open: false }));
                  }}><input name="date" type="date" required min={isoDay()} max={isoDay(7)} defaultValue={isoDay()} aria-label="Date du départ" />
                    <button className="danger" disabled={busy}>Fermer</button></form>
                  {s.closed.map((d) => <div key={d} className="row small"><span className="tag bad">{day(d)} fermé</span>
                    <button className="alt" disabled={busy} onClick={() => act(() => call("partner_set_departure", { p_schedule: s.id, p_date: d, p_open: true }))}>Rouvrir</button></div>)}
                </td>
              </tr>
            );
          })}</tbody>
        </table></div>
        <form className="grid two stub" onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget, f = new FormData(form);
          act(() => call("partner_add_schedule", { p_station: f.get("station"), p_destination: f.get("to"), p_time: f.get("time"), p_price: Number(f.get("price")) }))
            .then((ok) => ok && form.reset());
        }}>
          <label>Gare de départ<select name="station" required>{data.stations.map((s) => <option key={s.id} value={s.id}>{s.city}, {s.name}</option>)}</select></label>
          <label>Destination<input name="to" required /></label>
          <label>Heure<input name="time" type="time" required /></label>
          <label>Prix du ticket (F)<input name="price" type="number" min={1} required /></label>
          <button disabled={busy}>Ajouter l’horaire</button>
        </form>
      </section>

      <section className="card">
        <h2>Voyageurs, 30 derniers jours et à venir</h2>
        <div className="scroll"><table>
          <thead><tr><th>Départ</th><th>Voyageur</th><th>Ticket</th><th>Prix</th><th>État</th></tr></thead>
          <tbody>{data.orders.map((o) => (
            <tr key={o.id}><td>{o.from} – {o.to}<br /><span className="soft">{day(o.date)} à {o.time}</span></td>
              <td>{o.name}<br /><span className="soft">{o.reference}</span></td>
              <td>{o.ticket_number ?? "–"}{o.seat && `, place ${o.seat}`}</td><td>{francs(o.price)}</td>
              <td><span className={`tag ${STATUS[o.status][1]}`}>{STATUS[o.status][0]}</span></td></tr>
          ))}</tbody>
        </table></div>
        {data.orders.length === 0 && <p className="soft">Aucune réservation pour le moment.</p>}
      </section>
    </>
  );
}
