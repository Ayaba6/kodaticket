"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { MIN_PASSWORD } from "@/lib/password";
import { call } from "@/lib/supabase";
import { getPosition } from "@/lib/device";
import { useLive } from "@/lib/useLive";

type Schedule = { id: string; company: string; from: string; destination: string; time: string; price: number; service_fee: number; company_commission: number; active: boolean };
type Data = {
  companies: { id: string; name: string; active: boolean }[];
  stations: { id: string; company: string; city: string; name: string; radius_m: number }[];
  schedules: Schedule[];
  staff: { id: string; full_name: string; role: string; company: string | null; station: string | null; active: boolean; must_change_password?: boolean }[];
};
const ROLES: Record<string, string> = {
  company: "Compagnie (toutes ses gares)", station: "Gare (une seule)",
  agent: "Agent Kodaticket", supervisor: "Superviseur Kodaticket", admin: "Super administrateur",
};

export default function Admin({ me }: { me: string }) {
  const { data, error, busy, act } = useLive<Data>("admin_catalog", 60000);
  const [role, setRole] = useState("company");
  const [resetting, setResetting] = useState<Data["staff"][number]>();
  if (!data) return <p>{error || "Chargement…"}</p>;

  const submit = (action: (f: FormData) => Promise<unknown>) => (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    act(() => action(new FormData(form))).then((ok) => ok && form.reset());
  };
  const num = (f: FormData, k: string) => Number(f.get(k));
  const stations = data.stations.map((s) => <option key={s.id} value={s.id}>{s.company}, {s.city}, {s.name}</option>);

  return (
    <>
      {error && <p className="msg bad" role="alert">{error}</p>}

      <section className="card">
        <h2>Horaires et tarifs (en F)</h2>
        <div className="scroll"><table>
          <thead><tr><th>Trajet</th><th>Heure</th><th>Ticket</th><th>Frais client</th><th>Commission compagnie</th><th>En vente</th><th></th></tr></thead>
          <tbody>{data.schedules.map((s) => <Row key={`${s.id}-${s.price}-${s.service_fee}-${s.company_commission}-${s.active}`} s={s} busy={busy}
            save={(p) => act(() => call("update_schedule", { p_id: s.id, ...p }))} />)}</tbody>
        </table></div>
        <form className="grid two stub" onSubmit={submit((f) => call("add_schedule", {
          p_station: f.get("station"), p_destination: f.get("to"), p_time: f.get("time"), p_price: num(f, "price"), p_fee: num(f, "fee"), p_commission: num(f, "commission") }))}>
          <label>Gare de départ<select name="station" required defaultValue=""><option value="" disabled>Choisir</option>{stations}</select></label>
          <label>Destination<input name="to" required /></label>
          <label>Heure<input name="time" type="time" required /></label>
          <label>Prix du ticket<input name="price" type="number" min={1} required /></label>
          <label>Frais client<input name="fee" type="number" min={0} defaultValue={250} required /></label>
          <label>Commission compagnie<input name="commission" type="number" min={0} defaultValue={250} required /></label>
          <button disabled={busy}>Ajouter l’horaire</button>
        </form>
      </section>

      <section className="card">
        <h2>Compagnies et gares</h2>
        <div className="scroll"><table>
          <thead><tr><th>Compagnie</th><th>État</th><th></th></tr></thead>
          <tbody>{data.companies.map((c) => (
            <tr key={c.id}><td>{c.name}</td><td><span className={`tag ${c.active ? "good" : "bad"}`}>{c.active ? "Active" : "Suspendue"}</span></td>
              <td><button className={c.active ? "danger" : "alt"} disabled={busy} onClick={() => {
                if (!c.active || confirm(`Suspendre ${c.name} ? Ses ventes s'arrêtent et ses comptes sont bloqués.`)) act(() => call("set_company_active", { p_id: c.id, p_active: !c.active }));
              }}>{c.active ? "Suspendre" : "Réactiver"}</button></td></tr>
          ))}</tbody>
        </table></div>
        <ul>{data.stations.map((s) => <li key={s.id}>{s.company}, {s.city}, {s.name} (rayon {s.radius_m} m)</li>)}</ul>
        <form className="row stub" style={{ alignItems: "end" }} onSubmit={submit((f) => call("add_company", { p_name: f.get("name") }))}>
          <label style={{ flex: 1 }}>Nouvelle compagnie<input name="name" required minLength={2} /></label>
          <button disabled={busy}>Ajouter la compagnie</button>
        </form>
        <form className="grid two stub" onSubmit={submit((f) => call("add_station", {
          p_company: f.get("company"), p_city: f.get("city"), p_name: f.get("name"), p_lat: num(f, "lat"), p_lng: num(f, "lng"), p_radius: num(f, "radius") }))}>
          <label>Compagnie<select name="company" required defaultValue=""><option value="" disabled>Choisir</option>{data.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>Ville<input name="city" required /></label>
          <label>Nom de la gare<input name="name" required /></label>
          <label>Rayon accepté (m)<input name="radius" type="number" min={50} max={2000} defaultValue={200} required /></label>
          <label>Latitude<input name="lat" type="number" step="any" min={-90} max={90} required /></label>
          <label>Longitude<input name="lng" type="number" step="any" min={-180} max={180} required /></label>
          <button type="button" className="alt" disabled={busy} onClick={(e) => {
            const form = e.currentTarget.form!;
            act(async () => {
              const pos = await getPosition();
              (form.elements.namedItem("lat") as HTMLInputElement).value = pos.lat.toFixed(6);
              (form.elements.namedItem("lng") as HTMLInputElement).value = pos.lng.toFixed(6);
            });
          }}>Utiliser ma position</button>
          <button disabled={busy}>Ajouter la gare</button>
        </form>
      </section>

      <section className="card">
        <h2>Comptes clients et équipe</h2>
        <div className="scroll"><table>
          <thead><tr><th>Nom</th><th>Type</th><th>Compagnie</th><th>Gare</th><th></th></tr></thead>
          <tbody>{data.staff.map((p) => (
            <tr key={p.id}><td>{p.full_name}{p.must_change_password && <><br /><span className="tag warn">Mot de passe provisoire</span></>}</td><td>{ROLES[p.role]}</td><td>{p.company ?? "–"}</td><td>{p.station ?? "–"}</td>
              <td>{p.id !== me && <div className="row">
                <button className="alt" disabled={busy} onClick={() => setResetting(p)}>Mot de passe oublié</button>
                <button className={p.active ? "danger" : "alt"} disabled={busy} onClick={() => act(() => call("set_staff_active", { p_id: p.id, p_active: !p.active }))}>{p.active ? "Désactiver" : "Réactiver"}</button>
              </div>}</td></tr>
          ))}</tbody>
        </table></div>
        {resetting && (
          <form className="grid stub" key={resetting.id} onSubmit={(e) => {
            e.preventDefault();
            const password = new FormData(e.currentTarget).get("password");
            act(() => api("/api/password", "PUT", { id: resetting.id, password })).then((ok) => ok && setResetting(undefined));
          }}>
            <h3>Nouveau mot de passe provisoire pour {resetting.full_name}</h3>
            <p className="soft small">Son accès est bloqué jusqu’à ce que cette personne se connecte avec lui et choisisse le sien.</p>
            <label>Mot de passe provisoire<input name="password" type="password" minLength={MIN_PASSWORD} required autoComplete="new-password" /></label>
            <div className="row"><button disabled={busy}>Enregistrer</button><button type="button" className="alt" onClick={() => setResetting(undefined)}>Annuler</button></div>
          </form>
        )}
        <form className="grid two stub" onReset={() => setRole("company")} onSubmit={submit((f) => api("/api/staff", "POST", Object.fromEntries(f)))}>
          <label>Nom complet<input name="name" required /></label>
          <label>Adresse e-mail<input name="email" type="email" required autoComplete="off" /></label>
          <label>Mot de passe provisoire<input name="password" type="password" minLength={MIN_PASSWORD} required autoComplete="new-password" /></label>
          <label>Type de compte<select name="role" value={role} onChange={(e) => setRole(e.target.value)}>{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          {role === "company" && <label>Compagnie<select name="company" required defaultValue=""><option value="" disabled>Choisir</option>{data.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
          {(role === "station" || role === "agent") && <label>Gare<select name="station" required defaultValue=""><option value="" disabled>Choisir</option>{stations}</select></label>}
          <button disabled={busy}>Créer le compte</button>
        </form>
      </section>
    </>
  );
}

function Row({ s, busy, save }: { s: Schedule; busy: boolean; save: (p: Record<string, unknown>) => void }) {
  const id = `h-${s.id}`;
  return (
    <tr>
      <td>{s.from} – {s.destination}<br /><span className="soft">{s.company}</span></td><td>{s.time}</td>
      <td><input form={id} name="price" type="number" min={1} defaultValue={s.price} aria-label="Prix du ticket" required /></td>
      <td><input form={id} name="fee" type="number" min={0} defaultValue={s.service_fee} aria-label="Frais client" required /></td>
      <td><input form={id} name="commission" type="number" min={0} defaultValue={s.company_commission} aria-label="Commission compagnie" required /></td>
      <td><input form={id} name="active" type="checkbox" defaultChecked={s.active} aria-label="En vente" style={{ minWidth: 0, width: 22, minHeight: 22 }} /></td>
      <td><form id={id} onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        save({ p_price: Number(f.get("price")), p_fee: Number(f.get("fee")), p_commission: Number(f.get("commission")), p_active: f.get("active") === "on" });
      }}><button className="alt" disabled={busy}>Enregistrer</button></form></td>
    </tr>
  );
}
