"use client";
import { useRef, useState } from "react";
import { Icon } from "@/app/icons";
import Sheet from "@/app/Sheet";
import { getPosition } from "@/lib/device";
import { message } from "@/lib/format";
import { call } from "@/lib/supabase";
import { Empty, Form, initials, Loading, plural, Tag, useUi, type Catalog, type Company, type Live } from "./ui";

export default function Companies({ live }: { live: Live<Catalog> }) {
  const [sheet, setSheet] = useState<"company" | { station: string }>();
  const { notify, confirm } = useUi();
  if (!live.data) return <Loading error={live.error} />;
  const { companies, stations, schedules, staff } = live.data;
  const show = (s: NonNullable<typeof sheet>) => { live.clear(); setSheet(s); };
  const done = (text: string) => (ok: boolean) => { if (ok) { setSheet(undefined); notify(text); } };
  const set = (c: Company, active: boolean) => live.act(() => call("set_company_active", { p_id: c.id, p_active: active })).then((ok) => ok && notify(active ? `${c.name} est réactivée` : `${c.name} est suspendue`));

  return (
    <>
      {live.error && !sheet && <p className="msg bad" role="alert">{live.error}</p>}
      <div className="bar"><p className="soft">{plural(companies.length, "compagnie")}, {plural(stations.length, "gare")}</p><button onClick={() => show("company")}><Icon name="plus" size={18} />Nouvelle compagnie</button></div>
      {companies.length === 0 && <section className="panel"><Empty icon="building" title="Ajoutez votre première compagnie">Vous pourrez ensuite créer ses gares, ses horaires et ses comptes.</Empty></section>}
      {companies.map((c) => {
        const own = stations.filter((s) => s.company_id === c.id);
        return (
          <section key={c.id} className="panel firm">
            <header><span className="avatar square" aria-hidden="true">{initials(c.name)}</span><div><h2>{c.name}</h2>
              <p className="soft">{plural(schedules.filter((s) => own.some((o) => o.id === s.station_id)).length, "horaire")}, {plural(staff.filter((s) => s.company === c.name).length, "compte")}</p></div>
              <Tag kind={c.active ? "good" : "bad"}>{c.active ? "Active" : "Suspendue"}</Tag></header>
            {own.length === 0 ? <p className="soft pad">Aucune gare pour le moment.</p> : <ul className="lines">{own.map((s) => (
              <li key={s.id}><Icon name="map" size={20} /><p><strong>{s.city}, {s.name}</strong><span>Agent accepté jusqu’à {s.radius_m} m</span></p>
                <a className="end" href={`https://www.openstreetmap.org/?mlat=${s.lat}&mlon=${s.lng}#map=17/${s.lat}/${s.lng}`} target="_blank" rel="noreferrer">Carte</a></li>))}</ul>}
            <footer><button className="alt" onClick={() => show({ station: c.id })}><Icon name="plus" size={18} />Ajouter une gare</button>
              <button className={c.active ? "quiet" : "alt"} disabled={live.busy} onClick={() => (c.active ? confirm({ title: `Suspendre ${c.name} ?`, text: "Ses ventes s’arrêtent et ses comptes sont bloqués tout de suite. Vous pourrez la réactiver.", label: "Suspendre", run: () => set(c, false) }) : set(c, true))}>{c.active ? "Suspendre" : "Réactiver"}</button></footer>
          </section>);
      })}

      {sheet === "company" && <Sheet title="Nouvelle compagnie" onClose={() => setSheet(undefined)}>
        <Form live={live} label="Ajouter la compagnie" submit={(f) => live.act(() => call("add_company", { p_name: f.get("name") })).then(done("Compagnie ajoutée"))}>
          <label>Nom de la compagnie<input name="name" required minLength={2} autoComplete="off" /></label></Form></Sheet>}
      {typeof sheet === "object" && <Sheet title="Nouvelle gare" onClose={() => setSheet(undefined)}>
        <p className="soft">{companies.find((c) => c.id === sheet.station)?.name}</p>
        <Form live={live} label="Ajouter la gare" submit={(f) => live.act(() => call("add_station", { p_company: sheet.station, p_city: f.get("city"), p_name: f.get("name"), p_lat: Number(f.get("lat")), p_lng: Number(f.get("lng")), p_radius: Number(f.get("radius")) })).then(done("Gare ajoutée"))}>
          <label>Ville<input name="city" required autoComplete="off" /></label><label>Nom de la gare<input name="name" required autoComplete="off" /></label>
          <Place /><label>Distance acceptée pour l’agent (en mètres)<input name="radius" type="number" min={50} max={2000} defaultValue={200} required /></label></Form></Sheet>}
    </>
  );
}

function Place() {
  const lat = useRef<HTMLInputElement>(null), lng = useRef<HTMLInputElement>(null);
  const [state, setState] = useState("");
  return (
    <fieldset><legend>Position de la gare</legend>
      <button type="button" className="alt" onClick={async () => {
        setState("Recherche de votre position…");
        try { const p = await getPosition(); lat.current!.value = p.lat.toFixed(6); lng.current!.value = p.lng.toFixed(6); setState(`Position relevée, précise à ${Math.round(p.accuracy)} m`); }
        catch (e) { setState(message(e)); }
      }}><Icon name="map" size={18} />Je suis à la gare</button>
      {state && <p className="soft small" role="status">{state}</p>}
      <div className="pair"><label>Latitude<input ref={lat} name="lat" type="number" step="any" min={-90} max={90} required /></label><label>Longitude<input ref={lng} name="lng" type="number" step="any" min={-180} max={180} required /></label></div>
    </fieldset>
  );
}
