"use client";
import { useState } from "react";
import { Icon } from "@/app/icons";
import Sheet from "@/app/Sheet";
import { api } from "@/lib/api";
import { MIN_PASSWORD } from "@/lib/password";
import { showPhone } from "@/lib/phone";
import { call } from "@/lib/supabase";
import { Empty, Filters, Form, initials, Loading, matches, Search, Tag, useUi, type Catalog, type Live, type Staff } from "./ui";

const ROLES: Record<string, [string, string]> = {
  company: ["Compagnie", "Voit toutes ses gares"], station: ["Gare", "Voit une seule gare"], agent: ["Agent", "Achète et remet les tickets"],
  supervisor: ["Superviseur", "Contrôle les agents"], admin: ["Super administrateur", "Tous les droits"],
};

export default function Accounts({ live, me }: { live: Live<Catalog>; me: string }) {
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [sheet, setSheet] = useState<"new" | Staff>();
  const [number, setNumber] = useState<Staff>();
  const [role, setRole] = useState("company");
  const { notify, confirm } = useUi();
  if (!live.data) return <Loading error={live.error} />;
  const { staff, companies, stations } = live.data;
  const rows = staff.filter((p) => (filter === "all" || p.role === filter) && matches(query, p.full_name, p.company, p.station, p.phone ?? "", p.phone ? showPhone(p.phone) : ""));
  const show = (s: NonNullable<typeof sheet>) => { live.clear(); setRole("company"); setSheet(s); };
  const done = (text: string) => (ok: boolean) => { if (ok) { setSheet(undefined); setNumber(undefined); notify(text); } };
  const set = (p: Staff, active: boolean) => live.act(() => call("set_staff_active", { p_id: p.id, p_active: active })).then((ok) => ok && notify(`${p.full_name} : compte ${active ? "réactivé" : "désactivé"}`));
  const phone = (value = "") => <label>Numéro de téléphone<input name="phone" type="tel" inputMode="tel" required defaultValue={value} placeholder="70 12 34 56" autoComplete="off" /><small>Il servira à se connecter. Aucun SMS n’est envoyé : donnez-lui son mot de passe vous-même.</small></label>;
  const password = <label>Mot de passe provisoire<input name="password" type="password" minLength={MIN_PASSWORD} required autoComplete="new-password" /><small>{MIN_PASSWORD} caractères minimum. La personne choisira le sien à la première connexion.</small></label>;

  return (
    <>
      {live.error && !sheet && !number && <p className="msg bad" role="alert">{live.error}</p>}
      <div className="bar"><Search value={query} onChange={setQuery} label="Nom, numéro, compagnie ou gare" /><button onClick={() => show("new")}><Icon name="plus" size={18} />Nouveau compte</button>
        <Filters label="Type de compte" value={filter} onChange={setFilter} items={[["all", "Tous", staff.length], ...Object.entries(ROLES).map(([k, [name]]): [string, string, number] => [k, name, staff.filter((p) => p.role === k).length]).filter((i) => i[2] > 0)]} /></div>
      <section className="panel flush">
        {rows.length === 0 ? <Empty icon="users" title="Aucun compte ne correspond" /> : (
          <table className="stack"><thead><tr><th>Personne</th><th>Type</th><th>Rattachement</th><th>État</th><th><span className="hide">Actions</span></th></tr></thead>
            <tbody>{rows.map((p) => (
              <tr key={p.id}><td><div className="person"><span className="avatar" aria-hidden="true">{initials(p.full_name)}</span><span><strong>{p.full_name}</strong>{p.phone && <small>{showPhone(p.phone)}</small>}</span></div></td><td>{ROLES[p.role][0]}</td>
                <td>{p.company ?? "Kodaticket"}{p.station && <small>{p.station}</small>}</td>
                <td><div className="tags"><Tag kind={p.active ? "good" : "bad"}>{p.active ? "Actif" : "Désactivé"}</Tag>{p.must_change_password && <Tag kind="warn">Mot de passe provisoire</Tag>}</div></td>
                <td className="num">{p.id === me ? <span className="soft">Vous</span> : <div className="acts"><button className="quiet" disabled={live.busy} aria-label={`Nouveau mot de passe pour ${p.full_name}`} onClick={() => show(p)}>Mot de passe</button>
                  {p.role === "agent" && <button className="quiet" disabled={live.busy} onClick={() => { live.clear(); setNumber(p); }} aria-label={`${p.phone ? "Changer" : "Ajouter"} le numéro de ${p.full_name}`}>Numéro</button>}
                  <button className="quiet" disabled={live.busy} onClick={() => (p.active ? confirm({ title: `Désactiver ${p.full_name} ?`, text: "Cette personne perd son accès tout de suite. Vous pourrez réactiver son compte.", label: "Désactiver", run: () => set(p, false) }) : set(p, true))}>{p.active ? "Désactiver" : "Réactiver"}</button></div>}</td></tr>))}</tbody></table>)}
      </section>

      {sheet === "new" && <Sheet title="Nouveau compte" onClose={() => setSheet(undefined)}>
        <Form live={live} label="Créer le compte" submit={(f) => live.act(() => api("/api/staff", "POST", Object.fromEntries(f))).then(done("Compte créé"))}>
          <fieldset className="roles"><legend>Type de compte</legend>{Object.entries(ROLES).map(([k, [name, text]]) => <label key={k}><input type="radio" name="role" value={k} checked={role === k} onChange={() => setRole(k)} /><span><strong>{name}</strong>{text}</span></label>)}</fieldset>
          {role === "company" && <label>Compagnie<select name="company" required defaultValue=""><option value="" disabled>Choisir</option>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
          {(role === "station" || role === "agent") && <label>Gare<select name="station" required defaultValue=""><option value="" disabled>Choisir</option>{stations.map((s) => <option key={s.id} value={s.id}>{s.company}, {s.city}, {s.name}</option>)}</select></label>}
          <label>Nom complet<input name="name" required autoComplete="off" /></label>{role === "agent" ? phone() : <label>Adresse e-mail<input name="email" type="email" required autoComplete="off" /></label>}{password}</Form></Sheet>}
      {number && <Sheet title="Numéro de connexion" onClose={() => setNumber(undefined)}>
        <p><strong>{number.full_name}</strong> se connectera avec ce numéro à la place de {number.phone ? showPhone(number.phone) : "son e-mail"}. Son mot de passe reste le même.</p>
        <Form live={live} label="Enregistrer" submit={(f) => live.act(() => api("/api/staff", "PUT", { id: number.id, phone: f.get("phone") })).then(done("Numéro enregistré"))}>{phone(number.phone ? showPhone(number.phone) : "")}</Form></Sheet>}
      {typeof sheet === "object" && <Sheet title="Nouveau mot de passe" onClose={() => setSheet(undefined)}>
        <p>Pour <strong>{sheet.full_name}</strong>. Son accès est bloqué jusqu’à sa prochaine connexion avec ce mot de passe.</p>
        <Form live={live} label="Enregistrer" submit={(f) => live.act(() => api("/api/password", "PUT", { id: sheet.id, password: f.get("password") })).then(done("Mot de passe provisoire enregistré"))}>{password}</Form></Sheet>}
    </>
  );
}
