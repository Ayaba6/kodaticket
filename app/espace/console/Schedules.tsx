"use client";
import { useState } from "react";
import { Icon } from "@/app/icons";
import Sheet from "@/app/Sheet";
import { francs } from "@/lib/format";
import { call } from "@/lib/supabase";
import { Empty, Form, Loading, matches, plural, Search, Tag, useUi, type Catalog, type Live, type Schedule } from "./ui";

export default function Schedules({ live }: { live: Live<Catalog> }) {
  const [company, setCompany] = useState("");
  const [query, setQuery] = useState("");
  const [sheet, setSheet] = useState<"new" | Schedule>();
  const { notify } = useUi();
  if (!live.data) return <Loading error={live.error} />;
  const { schedules, stations, companies } = live.data;
  const rows = schedules.filter((s) => (!company || s.company === company) && matches(query, s.from, s.destination, s.company, s.time));
  const groups = [...rows.reduce((m, s) => { const k = `${s.station_id}|${s.destination}`; return m.set(k, [...(m.get(k) ?? []), s]); }, new Map<string, Schedule[]>())];
  const update = (s: Schedule, p: Partial<Schedule>) => { const n = { ...s, ...p }; return live.act(() => call("update_schedule", { p_id: s.id, p_price: n.price, p_fee: n.service_fee, p_commission: n.company_commission, p_active: n.active })); };
  const show = (s: NonNullable<typeof sheet>) => { live.clear(); setSheet(s); };
  const done = (text: string) => (ok: boolean) => { if (ok) { setSheet(undefined); notify(text); } };
  const edited = typeof sheet === "object" ? sheet : undefined;
  const money = (s?: Schedule) => <>
    <label>Prix du ticket au guichet (F)<input name="price" type="number" inputMode="numeric" min={1} defaultValue={s?.price} required /></label>
    <div className="pair"><label>Frais payés par le client (F)<input name="fee" type="number" inputMode="numeric" min={0} defaultValue={s?.service_fee ?? 250} required /></label>
      <label>Commission de la compagnie (F)<input name="commission" type="number" inputMode="numeric" min={0} defaultValue={s?.company_commission ?? 250} required /></label></div></>;
  const num = (f: FormData, k: string) => Number(f.get(k));

  return (
    <>
      {live.error && !sheet && <p className="msg bad" role="alert">{live.error}</p>}
      <div className="bar"><Search value={query} onChange={setQuery} label="Ville, compagnie ou heure" />
        {companies.length > 1 && <select value={company} onChange={(e) => setCompany(e.target.value)} aria-label="Compagnie"><option value="">Toutes les compagnies</option>{companies.map((c) => <option key={c.id}>{c.name}</option>)}</select>}
        <button disabled={!stations.length} onClick={() => show("new")}><Icon name="plus" size={18} />Nouvel horaire</button></div>
      {groups.length === 0 && <section className="panel"><Empty icon="clock" title={schedules.length ? "Aucun horaire ne correspond" : "Aucun horaire"}>{schedules.length ? "Changez la recherche ou la compagnie." : stations.length ? "Ajoutez le premier départ d’une gare." : "Ajoutez d’abord une compagnie et sa gare."}</Empty></section>}
      {groups.map(([key, list]) => (
        <section key={key} className="panel line"><header><div><h2>{list[0].from} – {list[0].destination}</h2><p className="soft">{list[0].company}, {stations.find((s) => s.id === list[0].station_id)?.name}</p></div>
          <Tag>{plural(list.filter((s) => s.active).length, "départ")} en vente</Tag></header>
          <ul>{list.map((s) => (
            <li key={s.id} className={s.active ? "" : "off"}><strong className="time">{s.time}</strong>
              <p><strong>{francs(s.price + s.service_fee)}</strong><span>payés par le client</span></p><p><strong>{francs(s.price)}</strong><span>au guichet</span></p>
              <p><strong>{francs(s.service_fee + s.company_commission)}</strong><span>pour Kodaticket</span></p>
              <button className="quiet" onClick={() => show(s)} aria-label={`Modifier le départ de ${s.time}`}>Modifier</button>
              <button role="switch" className="switch" aria-checked={s.active} aria-label={`En vente, départ de ${s.time}`} disabled={live.busy} onClick={() => update(s, { active: !s.active }).then((ok) => ok && notify(s.active ? `Départ de ${s.time} retiré de la vente` : `Départ de ${s.time} remis en vente`))}><i /></button>
            </li>))}</ul></section>))}

      {sheet === "new" && <Sheet title="Nouvel horaire" onClose={() => setSheet(undefined)}>
        <Form live={live} label="Ajouter l’horaire" submit={(f) => live.act(() => call("add_schedule", { p_station: f.get("station"), p_destination: f.get("to"), p_time: f.get("time"), p_price: num(f, "price"), p_fee: num(f, "fee"), p_commission: num(f, "commission") })).then(done("Horaire ajouté"))}>
          <label>Gare de départ<select name="station" required defaultValue=""><option value="" disabled>Choisir</option>{stations.map((s) => <option key={s.id} value={s.id}>{s.company}, {s.city}, {s.name}</option>)}</select></label>
          <label>Destination<input name="to" required list="villes" autoComplete="off" /></label><datalist id="villes">{[...new Set([...stations.map((s) => s.city), ...schedules.map((s) => s.destination)])].map((v) => <option key={v} value={v} />)}</datalist>
          <label>Heure de départ<input name="time" type="time" required /></label>{money()}</Form></Sheet>}
      {edited && <Sheet title={`Départ de ${edited.time}`} onClose={() => setSheet(undefined)}>
        <p className="soft">{edited.from} – {edited.destination}, {edited.company}</p>
        <Form live={live} label="Enregistrer" submit={(f) => update(edited, { price: num(f, "price"), service_fee: num(f, "fee"), company_commission: num(f, "commission") }).then(done("Prix enregistrés"))}>{money(edited)}<p className="soft small">Les commandes déjà passées gardent leur prix.</p></Form></Sheet>}
    </>
  );
}
