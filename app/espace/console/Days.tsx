"use client";
import { useState } from "react";
import { Icon } from "@/app/icons";
import Sheet from "@/app/Sheet";
import { clock, francs } from "@/lib/format";
import { call } from "@/lib/supabase";
import { Empty, Loading, Panel, Tag, useUi, type Day, type Follow, type Live } from "./ui";

const STATUS: Record<string, [string, string]> = { pending: ["À vérifier", "warn"], open: ["En service", "good"], rejected: ["Refusée", "bad"], closed: ["Terminée", ""] };
const meters = (n: number) => (n < 10000 ? `${n.toLocaleString("fr-FR")} m` : `${Math.round(n / 1000).toLocaleString("fr-FR")} km`);
const MapLink = ({ d }: { d: Day }) => <a className="mapline" href={`https://www.openstreetmap.org/?mlat=${d.lat}&mlon=${d.lng}#map=17/${d.lat}/${d.lng}`} target="_blank" rel="noreferrer"><Icon name="map" size={18} />Voir sur la carte</a>;

/** Schéma à l'échelle : la zone autorisée autour de la gare, et l'agent à sa distance réelle. */
function Reach({ d }: { d: Day }) {
  const far = d.distance_m > d.radius_m, scale = 150 / Math.max(d.distance_m, d.radius_m * 1.3);
  const x = 55 + d.distance_m * scale;
  return (
    <svg className="reach" viewBox="0 0 250 130" role="img" aria-label={`Agent à ${meters(d.distance_m)} de la gare, zone autorisée de ${d.radius_m} m`}>
      <circle cx="55" cy="65" r={Math.max(12, d.radius_m * scale)} className="zone" /><path d={`M55 65H${x}`} className="gap" />
      <circle cx="55" cy="65" r="7" className="gare" /><circle cx={x} cy="65" r="9" className={far ? "who far" : "who"} />
      <text x="55" y="114" textAnchor="middle">Gare</text><text x={Math.min(x, 222)} y="42" textAnchor="middle">Agent</text>
    </svg>
  );
}

export default function Days({ live }: { live: Live<Follow> }) {
  const [open, setOpen] = useState<string>();
  const { notify, confirm } = useUi();
  if (!live.data) return <Loading error={live.error} />;
  const { days } = live.data;
  const others = days.filter((d) => d.status !== "pending"), shown = days.find((d) => d.id === open);
  const review = (d: Day, ok: boolean) => live.act(() => call("review_day", { p_day: d.id, p_accept: ok })).then((done) => done && notify(`${d.agent} : ouverture ${ok ? "acceptée" : "refusée"}`));

  return (
    <>
      {live.error && <p className="msg bad" role="alert">{live.error}</p>}
      {days.filter((d) => d.status === "pending").map((d) => (
        <section key={d.id} className="review">
          <Reach d={d} />
          <div><Tag kind="warn">Ouverture à vérifier</Tag><h2>{d.agent}</h2><p className="soft">{d.station}, {d.city}, le {clock(d.opened_at)}</p>
            <p><strong className={d.distance_m > d.radius_m ? "far" : "far ok"}>{meters(d.distance_m)}</strong> de la gare, pour {d.radius_m} m autorisés. {d.accuracy_m > 200 ? `Position trop imprécise (${meters(d.accuracy_m)}).` : `Précision du GPS : ${d.accuracy_m} m.`}</p>
            <MapLink d={d} />
            <div className="choice"><button className="alt" disabled={live.busy} onClick={() => confirm({ title: "Refuser cette ouverture ?", text: `${d.agent} ne pourra pas vendre à ${d.station} avec cette journée.`, label: "Refuser", run: () => review(d, false) })}>Refuser</button>
              <button disabled={live.busy} onClick={() => review(d, true)}>Accepter l’ouverture</button></div></div>
        </section>))}
      <Panel title="Journées des agents" note="Trois derniers jours">
        {others.length === 0 ? <Empty icon="shield" title="Aucune journée ouverte">Elles apparaîtront quand un agent ouvrira sa journée à la gare.</Empty> : (
          <table className="stack"><thead><tr><th>Agent</th><th>Ouverture</th><th>Distance</th><th className="num">Tickets achetés</th><th className="num">Dépensé au guichet</th><th>État</th></tr></thead>
            <tbody>{others.map((d) => (
              <tr key={d.id} className="press"><td><button className="cover" onClick={() => setOpen(d.id)}>{d.agent}</button><small>{d.station}, {d.city}</small></td>
                <td data-label="Ouverture">{clock(d.opened_at)}</td><td data-label="Distance"><Tag kind={d.distance_m > d.radius_m ? "bad" : "good"}>{meters(d.distance_m)}</Tag></td>
                <td className="num" data-label="Tickets achetés">{d.tickets}</td><td className="num" data-label="Dépensé au guichet">{francs(d.spent)}</td>
                <td><Tag kind={STATUS[d.status][1]}>{STATUS[d.status][0]}</Tag></td></tr>))}</tbody></table>)}
      </Panel>
      {shown && <Sheet title={shown.agent} onClose={() => setOpen(undefined)}>
        <Reach d={shown} />
        <dl><dt>Gare</dt><dd>{shown.station}, {shown.city}</dd><dt>Ouverture</dt><dd>{clock(shown.opened_at)}, à {meters(shown.distance_m)}</dd>
          {shown.closed_at && <><dt>Fermeture</dt><dd>{clock(shown.closed_at)}{shown.close_distance_m !== null && `, à ${meters(shown.close_distance_m)}`}</dd></>}
          <dt>Tickets achetés</dt><dd>{shown.tickets}</dd><dt className="total">Dépensé au guichet</dt><dd className="total">{francs(shown.spent)}</dd></dl>
        <MapLink d={shown} />
      </Sheet>}
    </>
  );
}
