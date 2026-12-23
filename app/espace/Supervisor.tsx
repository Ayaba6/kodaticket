"use client";
import { call } from "@/lib/supabase";
import { photoUrl } from "@/lib/device";
import { clock, day, francs } from "@/lib/format";
import { useLive } from "@/lib/useLive";

type Day = { id: string; agent: string; station: string; city: string; status: string; opened_at: string; closed_at: string | null; distance_m: number; accuracy_m: number; radius_m: number; lat: number; lng: number; selfie_path: string; opening_cash: number; closing_cash: number | null; close_distance_m: number | null; expected_cash: number };
type Order = { id: string; reference: string; status: string; name: string; phone: string; from: string; to: string; company: string; date: string; time: string; total: number; ticket_number: string | null; photo_path: string | null; reason: string | null; far: boolean; locked: boolean; late: boolean };
type Data = { days: Day[]; orders: Order[]; today: { tickets: number; collected: number; margin: number } };

const DAY: Record<string, [string, string]> = { pending: ["À vérifier", "warn"], open: ["Ouverte", "good"], rejected: ["Refusée", "bad"], closed: ["Fermée", ""] };
const ORDER: Record<string, [string, string]> = { paid: ["À acheter", "warn"], confirmed: ["Acheté", "good"], delivered: ["Remis", ""], refund_due: ["À rembourser", "bad"], refunded: ["Remboursé", ""] };
const Tag = ({ of: [text, kind] }: { of: [string, string] }) => <span className={`tag ${kind}`}>{text}</span>;

export default function Supervisor({ admin }: { admin: boolean }) {
  const { data, error, busy, act } = useLive<Data>("supervisor_dashboard");
  if (!data) return <p>{error || "Chargement…"}</p>;

  const show = (path: string) => {
    const tab = window.open("", "_blank");
    act(async () => {
      try { const url = await photoUrl(path); if (tab) tab.location.href = url; }
      catch (e) { tab?.close(); throw e; }
    });
  };
  const refund = (o: Order) => {
    const ref = prompt(`Référence du remboursement de ${francs(o.total)} au ${o.phone} :`);
    if (ref) act(() => call("mark_refunded", { p_order: o.id, p_reference: ref }));
  };

  return (
    <>
      {error && <p className="msg bad" role="alert">{error}</p>}
      <div className="card row">
        <div><span className="soft small">Tickets achetés aujourd’hui</span><div className="figure">{data.today.tickets}</div></div>
        <div><span className="soft small">Payé par les voyageurs</span><div className="figure">{francs(data.today.collected)}</div></div>
        <div><span className="soft small">Marge avant frais de paiement</span><div className="figure">{francs(data.today.margin)}</div></div>
      </div>

      <section className="card">
        <h2>Journées des agents</h2>
        <div className="scroll"><table>
          <thead><tr><th>Agent</th><th>État</th><th>Ouverture</th><th>Distance</th><th>Caisse attendue</th><th>Caisse comptée</th><th>Contrôle</th></tr></thead>
          <tbody>
            {data.days.map((d) => (
              <tr key={d.id}>
                <td>{d.agent}<br /><span className="soft">{d.station}, {d.city}</span></td>
                <td><Tag of={DAY[d.status]} /></td>
                <td>{clock(d.opened_at)}</td>
                <td><span className={`tag ${d.distance_m > d.radius_m ? "bad" : "good"}`}>{d.distance_m} m</span><br />
                  <a href={`https://www.openstreetmap.org/?mlat=${d.lat}&mlon=${d.lng}#map=17/${d.lat}/${d.lng}`} target="_blank" rel="noreferrer">Carte</a> <span className="soft">± {d.accuracy_m} m</span>
                  {d.close_distance_m !== null && <><br /><span className="soft">Fermée à {d.close_distance_m} m</span></>}</td>
                <td>{francs(d.expected_cash)}</td>
                <td>{d.closing_cash === null ? "–" : <>{francs(d.closing_cash)}{d.closing_cash !== d.expected_cash && <><br /><span className="tag bad">Écart {francs(d.closing_cash - d.expected_cash)}</span></>}</>}</td>
                <td><div className="row">
                  <button className="alt" disabled={busy} onClick={() => show(d.selfie_path)}>Selfie</button>
                  {d.status === "pending" && <>
                    <button disabled={busy} onClick={() => act(() => call("review_day", { p_day: d.id, p_accept: true }))}>Accepter</button>
                    <button className="danger" disabled={busy} onClick={() => act(() => call("review_day", { p_day: d.id, p_accept: false }))}>Refuser</button></>}
                </div></td>
              </tr>
            ))}
          </tbody>
        </table></div>
        {data.days.length === 0 && <p className="soft">Aucune journée ouverte ces trois derniers jours.</p>}
      </section>

      <section className="card">
        <h2>Commandes</h2>
        <div className="scroll"><table>
          <thead><tr><th>Référence</th><th>État</th><th>Voyageur</th><th>Départ</th><th>Total</th><th>Contrôle</th></tr></thead>
          <tbody>
            {data.orders.map((o) => (
              <tr key={o.id}>
                <td>{o.reference}{o.ticket_number && <><br /><span className="soft">Ticket {o.ticket_number}</span></>}</td>
                <td><Tag of={ORDER[o.status]} />{o.late && <> <span className="tag bad">En retard</span></>}{o.far && <> <span className="tag bad">Validé loin de la gare</span></>}
                  {o.reason && <><br /><span className="soft">{o.reason}</span></>}</td>
                <td>{o.name}<br /><a href={`tel:+226${o.phone}`}>{o.phone}</a></td>
                <td>{o.from} – {o.to}<br /><span className="soft">{day(o.date)} à {o.time}, {o.company}</span></td>
                <td>{francs(o.total)}</td>
                <td><div className="row">
                  {o.photo_path && <button className="alt" disabled={busy} onClick={() => show(o.photo_path!)}>Ticket</button>}
                  {o.status === "confirmed" && o.locked && <button disabled={busy} onClick={() => act(() => call("unlock_pickup", { p_order: o.id }))}>Débloquer</button>}
                  {admin && o.status === "refund_due" && <button disabled={busy} onClick={() => refund(o)}>Noter le remboursement</button>}
                </div></td>
              </tr>
            ))}
          </tbody>
        </table></div>
        {data.orders.length === 0 && <p className="soft">Aucune commande payée pour le moment.</p>}
      </section>
    </>
  );
}
