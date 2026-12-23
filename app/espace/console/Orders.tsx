"use client";
import { useEffect, useState } from "react";
import Sheet from "@/app/Sheet";
import { Icon } from "@/app/icons";
import { day, francs } from "@/lib/format";
import { call } from "@/lib/supabase";
import { Empty, Filters, Form, Loading, matches, Photo, Search, Tag, useUi, type Follow, type Live, type Order } from "./ui";

const STATUS: Record<string, [string, string]> = { paid: ["À acheter", "warn"], confirmed: ["Acheté", "good"], delivered: ["Remis", ""], refund_due: ["À rembourser", "bad"], refunded: ["Remboursé", ""] };
const KEYS = ["all", "late", "paid", "refund_due", "locked", "confirmed", "delivered", "refunded"] as const;
type Key = (typeof KEYS)[number];
const NAMES: Record<Key, string> = { all: "Toutes", late: "En retard", paid: "À acheter", refund_due: "À rembourser", locked: "Code bloqué", confirmed: "Achetées", delivered: "Remises", refunded: "Remboursées" };
const test = (k: Key) => (o: Order) => (k === "all" ? true : k === "late" ? o.late : k === "locked" ? o.status === "confirmed" && o.locked : o.status === k);

export default function Orders({ live, admin, filter }: { live: Live<Follow>; admin: boolean; filter: string }) {
  const [key, setKey] = useState<Key>("all");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string>();
  const { notify } = useUi();
  useEffect(() => setKey(KEYS.find((k) => k === filter) ?? "all"), [filter]);
  if (!live.data) return <Loading error={live.error} />;

  const { orders } = live.data;
  const rows = orders.filter(test(key)).filter((o) => matches(query, o.reference, o.name, o.phone, o.from, o.to, o.company, o.ticket_number));
  const order = orders.find((o) => o.id === open);
  const alerts = (o: Order) => <>{o.late && <Tag kind="bad">En retard</Tag>}{o.far && <Tag kind="bad">Validé loin de la gare</Tag>}{o.status === "confirmed" && o.locked && <Tag kind="warn">Code bloqué</Tag>}</>;

  return (
    <>
      {live.error && !order && <p className="msg bad" role="alert">{live.error}</p>}
      <div className="bar"><Search value={query} onChange={setQuery} label="Référence, nom, téléphone, ville" />
        <Filters label="État des commandes" value={key} onChange={setKey} items={KEYS.filter((k) => k === "all" || k === key || orders.some(test(k))).map((k) => [k, NAMES[k], orders.filter(test(k)).length])} /></div>
      <section className="panel flush">
        {rows.length === 0 ? <Empty icon="ticket" title={orders.length ? "Aucune commande ne correspond" : "Aucune commande payée pour le moment"}>{orders.length ? "Changez le filtre ou la recherche." : "Les commandes payées apparaîtront ici."}</Empty> : (
          <table className="stack"><thead><tr><th>Commande</th><th>Voyageur</th><th>Trajet</th><th>État</th><th className="num">Total</th></tr></thead>
            <tbody>{rows.map((o) => (
              <tr key={o.id} className="press"><td><button className="cover" onClick={() => { live.clear(); setOpen(o.id); }}>{o.reference}</button></td>
                <td>{o.name}<small>{o.phone}</small></td><td>{o.from} – {o.to}<small>{day(o.date)} à {o.time}, {o.company}</small></td>
                <td><div className="tags"><Tag kind={STATUS[o.status][1]}>{STATUS[o.status][0]}</Tag>{alerts(o)}</div></td><td className="num"><strong>{francs(o.total)}</strong></td></tr>))}</tbody></table>)}
      </section>
      <p className="soft small">Commandes payées des 7 derniers jours, et toutes celles qui restent à traiter{orders.length >= 200 && ". Seules les 200 plus récentes sont affichées"}.</p>

      {order && <Sheet title={order.reference} onClose={() => setOpen(undefined)}>
        <div className="tags"><Tag kind={STATUS[order.status][1]}>{STATUS[order.status][0]}</Tag>{alerts(order)}</div>
        <dl><dt>Voyageur</dt><dd>{order.name}</dd><dt>Téléphone</dt><dd><a href={`tel:+226${order.phone}`}>{order.phone}</a></dd>
          <dt>Trajet</dt><dd>{order.from} – {order.to}</dd><dt>Départ</dt><dd>{day(order.date)} à {order.time}</dd><dt>Compagnie</dt><dd>{order.company}</dd>
          {order.ticket_number && <><dt>Ticket papier</dt><dd>{order.ticket_number}</dd></>}{order.reason && <><dt>Motif</dt><dd>{order.reason}</dd></>}
          <dt className="total">Total payé</dt><dd className="total">{francs(order.total)}</dd></dl>
        {order.photo_path && <><h3>Photo du ticket</h3><Photo path={order.photo_path} alt={`Ticket papier de ${order.reference}`} /></>}
        {order.status === "confirmed" && order.locked && <div className="fields"><p className="soft">Cinq codes faux ont été saisis. Appelez le voyageur avant de débloquer.</p>
          {live.error && <p className="msg bad" role="alert">{live.error}</p>}
          <button disabled={live.busy} onClick={() => live.act(() => call("unlock_pickup", { p_order: order.id })).then((ok) => ok && notify("Code débloqué"))}><Icon name="key" />Débloquer le code</button></div>}
        {admin && order.status === "refund_due" && <Form live={live} label="Noter le remboursement" submit={(f) => live.act(() => call("mark_refunded", { p_order: order.id, p_reference: f.get("ref") })).then((ok) => { if (ok) { setOpen(undefined); notify("Remboursement noté"); } })}>
          <p className="soft">Envoyez d’abord {francs(order.total)} au {order.phone}, puis notez la référence de l’opération. Kodaticket n’envoie pas l’argent à votre place.</p>
          <label>Référence du remboursement<input name="ref" required minLength={3} autoComplete="off" /></label></Form>}
        {!admin && order.status === "refund_due" && <p className="msg warn">Seul le super administrateur peut noter le remboursement.</p>}
      </Sheet>}
    </>
  );
}
