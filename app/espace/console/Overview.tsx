"use client";
import { useState } from "react";
import { Icon } from "@/app/icons";
import { francs } from "@/lib/format";
import { useLive } from "@/lib/useLive";
import Chart from "./Chart";
import type { Go } from "./Console";
import { Empty, Filters, Loading, Panel, plural, type Catalog, type Follow } from "./ui";

export type Point = { date: string; tickets: number; collected: number; margin: number };
type Measure = "tickets" | "collected" | "margin";
type Data = {
  series: Point[]; previous: Record<Measure, number>; service: { paid: number; refunds: number };
  companies: { id: string; name: string; tickets: number; collected: number; margin: number }[];
  routes: { from: string; to: string; tickets: number }[];
  stations: { id: string; city: string; name: string; company: string; open: boolean; agents: number; tickets: number; waiting: number }[];
};
const MEASURES: [Measure, string][] = [["tickets", "Tickets achetés"], ["collected", "Payé par les voyageurs"], ["margin", "Marge avant frais de paiement"]];

export default function Overview({ follow, catalog, error, go }: { follow?: Follow; catalog?: Catalog; error: string; go: Go }) {
  const [days, setDays] = useState<"7" | "30" | "90">("30");
  const [measure, setMeasure] = useState<Measure>("tickets");
  const { data, error: failed } = useLive<Data>("admin_overview", 30000, { p_days: Number(days) });
  if (!follow || !catalog) return <Loading error={error} />;

  const show = (k: Measure, n: number) => (k === "tickets" ? n.toLocaleString("fr-FR") : francs(n));
  const total = (k: Measure) => data!.series.reduce((n, d) => n + d[k], 0);
  const best = Math.max(1, ...(data?.companies.map((c) => c.tickets) ?? []));

  return (
    <>
      {error && <p className="msg bad" role="alert">{error}</p>}
      <Setup catalog={catalog} go={go} />
      <Todo follow={follow} go={go} />

      {!data ? (failed ? (
        <div className="msg warn" role="alert"><p><strong>Les statistiques ne sont pas encore disponibles.</strong> {failed}</p></div>
      ) : <Loading />) : <>
        <section className="panel trend">
          <header><h2>Activité</h2><Filters label="Période" value={days} onChange={setDays} items={[["7", "7 jours"], ["30", "30 jours"], ["90", "90 jours"]]} /></header>
          <div className="measures" role="group" aria-label="Chiffre affiché dans le graphique">{MEASURES.map(([k, label]) => (
            <button key={k} aria-pressed={measure === k} onClick={() => setMeasure(k)}>
              <span>{label}</span><strong>{show(k, total(k))}</strong><Delta now={total(k)} before={data.previous[k]} days={data.series.length} />
            </button>))}</div>
          <Chart points={data.series} measure={measure} label={MEASURES.find((m) => m[0] === measure)![1]} format={(n) => show(measure, n)} />
        </section>

        <div className="columns">
          <Panel title="Gares en ce moment" note={`${data.stations.filter((s) => s.open).length} sur ${data.stations.length} avec un agent présent`}>
            {data.stations.length === 0 ? <Empty icon="map" title="Aucune gare" /> : <ul className="lines">{data.stations.map((s) => (
              <li key={s.id}><i className={`dot ${s.open ? "on" : ""}`} /><p><strong>{s.city}, {s.name}</strong><span>{s.company}</span></p>
                <p className="end"><strong>{s.open ? "Agent présent" : s.agents ? "Agent absent" : "Aucun agent"}</strong>
                  <span>{s.waiting > 0 ? `${s.waiting} à acheter, ` : ""}{plural(s.tickets, "ticket")} aujourd’hui</span></p></li>))}</ul>}
          </Panel>
          <Panel title="Compagnies" note={`Tickets achetés sur ${data.series.length} jours`}>
            {data.companies.length === 0 ? <Empty icon="building" title="Aucune compagnie" /> : <ul className="bars">{data.companies.map((c) => (
              <li key={c.id} title={`${francs(c.collected)} payés, ${francs(c.margin)} de marge`}><p><span>{c.name}</span><strong>{c.tickets.toLocaleString("fr-FR")}</strong></p><i style={{ width: `${(c.tickets / best) * 100}%` }} /><small>{francs(c.margin)} de marge</small></li>))}</ul>}
          </Panel>
          <Panel title="Trajets les plus demandés" note={`Tickets achetés sur ${data.series.length} jours`}>
            {data.routes.length === 0 ? <Empty icon="bus" title="Pas encore de ventes" /> : <ol className="lines rank">{data.routes.map((r) => (
              <li key={`${r.from}${r.to}`}><p><strong>{r.from} – {r.to}</strong></p><p className="end"><strong>{r.tickets.toLocaleString("fr-FR")}</strong></p></li>))}</ol>}
            <p className="foot">{data.service.paid === 0 ? "Aucune commande payée sur la période." : <>
              <strong>{(100 * data.service.refunds / data.service.paid).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %</strong> des commandes payées ont dû être remboursées ({data.service.refunds} sur {data.service.paid.toLocaleString("fr-FR")}).</>}</p>
          </Panel>
        </div>
      </>}
    </>
  );
}

function Delta({ now, before, days }: { now: number; before: number; days: number }) {
  if (!before) return <small>Pas de période précédente</small>;
  const p = Math.round(((now - before) / before) * 100);
  return <small><b className={p > 0 ? "up" : p < 0 ? "down" : ""}>{p > 0 ? "▲ +" : p < 0 ? "▼ −" : ""}{Math.abs(p)} %</b> sur les {days} jours d’avant</small>;
}

function Todo({ follow, go }: { follow: Follow; go: Go }) {
  const count = (f: (o: Follow["orders"][number]) => boolean) => follow.orders.filter(f).length;
  const items = [
    { n: count((o) => o.late), text: "en retard d’achat", kind: "bad", to: () => go("commandes", "late") },
    { n: count((o) => o.status === "refund_due"), text: "à rembourser", kind: "bad", to: () => go("commandes", "refund_due") },
    { n: count((o) => o.status === "confirmed" && o.locked), text: "avec code bloqué", kind: "warn", to: () => go("commandes", "locked") },
    { n: follow.days.filter((d) => d.status === "pending").length, text: "ouverture à vérifier", many: "ouvertures à vérifier", kind: "warn", to: () => go("agents") },
  ].filter((i) => i.n);
  if (!items.length) return <p className="calm"><Icon name="check" /><strong>Rien à traiter.</strong> Commandes et agents sont en ordre.</p>;
  return (
    <section className="todo" aria-label="À traiter">
      {items.map((i) => <button key={i.text} className={i.kind} onClick={i.to}><strong>{i.n}</strong><span>{i.many ? (i.n > 1 ? i.many : i.text) : `${i.n > 1 ? "commandes" : "commande"} ${i.text}`}</span><Icon name="arrow" size={18} /></button>)}
    </section>
  );
}

/** Guide affiché tant qu'aucun ticket ne peut être vendu. */
function Setup({ catalog, go }: { catalog: Catalog; go: Go }) {
  const steps = [
    { done: catalog.companies.length > 0, title: "Ajouter une compagnie", text: "Celle avec qui vous avez signé.", to: () => go("compagnies") },
    { done: catalog.stations.length > 0, title: "Ajouter sa gare", text: "Avec sa position, pour contrôler l’agent.", to: () => go("compagnies") },
    { done: catalog.schedules.length > 0, title: "Ajouter les horaires", text: "Destination, heure et prix du ticket.", to: () => go("horaires") },
    { done: catalog.staff.some((s) => s.role === "agent"), title: "Créer le compte de l’agent", text: "Il pourra ouvrir sa journée à la gare.", to: () => go("comptes") },
  ];
  const next = steps.findIndex((s) => !s.done);
  if (next < 0) return null;
  return (
    <section className="setup"><h2>Ouvrez votre première ligne</h2><p>{plural(steps.filter((s) => !s.done).length, "étape restante", "étapes restantes")} avant de vendre un ticket.</p>
      <ol>{steps.map((s, i) => <li key={s.title} className={s.done ? "done" : i === next ? "next" : ""}><i>{s.done ? <Icon name="check" size={18} /> : i + 1}</i><p><strong>{s.title}</strong>{s.text}</p>{i === next && <button onClick={s.to}>Commencer</button>}</li>)}</ol>
    </section>
  );
}
