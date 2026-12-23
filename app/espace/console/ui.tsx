"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { photoUrl } from "@/lib/device";
import { message } from "@/lib/format";
import { Icon } from "@/app/icons";

export type Live<T> = { data?: T; error: string; busy: boolean; act: (a: () => Promise<unknown>) => Promise<boolean>; clear: () => void };
export type Day = { id: string; agent: string; station: string; city: string; status: string; opened_at: string; closed_at: string | null; distance_m: number; accuracy_m: number; radius_m: number; lat: number; lng: number; close_distance_m: number | null; tickets: number; spent: number };
export type Order = { id: string; reference: string; status: string; name: string; phone: string; from: string; to: string; company: string; date: string; time: string; total: number; ticket_number: string | null; photo_path: string | null; reason: string | null; far: boolean; locked: boolean; late: boolean };
export type Follow = { days: Day[]; orders: Order[]; today: { tickets: number; collected: number; margin: number } };
export type Schedule = { id: string; station_id: string; company: string; from: string; destination: string; time: string; price: number; service_fee: number; company_commission: number; active: boolean };
export type Company = { id: string; name: string; active: boolean };
export type Station = { id: string; company_id: string; company: string; city: string; name: string; radius_m: number; lat: number; lng: number };
export type Staff = { id: string; phone?: string | null; full_name: string; role: string; company: string | null; station: string | null; active: boolean; must_change_password?: boolean };
export type Catalog = { companies: Company[]; stations: Station[]; schedules: Schedule[]; staff: Staff[] };

export const initials = (name: string) => name.split(/\s+/).filter((w) => /^\p{L}/u.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("fr-FR")} ${n > 1 ? many : one}`;
/** Recherche sans tenir compte des accents ni des majuscules. */
const flat = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const matches = (query: string, ...values: (string | null)[]) => flat(values.join(" ")).includes(flat(query.trim()));

type Question = { title: string; text: string; label: string; run: () => void };
export const Ui = createContext<{ notify: (text: string) => void; confirm: (q: Question) => void }>({ notify: () => {}, confirm: () => {} });
export const useUi = () => useContext(Ui);

export const Tag = ({ kind = "", children }: { kind?: string; children: React.ReactNode }) => <span className={`tag ${kind}`}>{children}</span>;

export function Panel({ title, note, action, children }: { title: string; note?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return <section className="panel"><header><div><h2>{title}</h2>{note && <p className="soft">{note}</p>}</div>{action}</header>{children}</section>;
}
export const Empty = ({ icon, title, children }: { icon: Parameters<typeof Icon>[0]["name"]; title: string; children?: React.ReactNode }) => (
  <div className="blank"><Icon name={icon} size={28} /><strong>{title}</strong>{children && <p className="soft">{children}</p>}</div>
);
export const Loading = ({ error }: { error?: string }) => (error ? <p className="msg bad" role="alert">{error}</p> : <div role="status" aria-label="Chargement"><div className="panel wait" /><div className="panel wait tall" /></div>);
export const Search = ({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) => (
  <div className="find"><Icon name="search" size={18} /><input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={label} aria-label={label} /></div>
);
export function Filters<K extends string>({ label, value, items, onChange }: { label: string; value: K; items: [K, string, number?][]; onChange: (k: K) => void }) {
  return <div className="filters" role="group" aria-label={label}>{items.map(([k, text, n]) => (
    <button key={k} aria-pressed={k === value} onClick={() => onChange(k)}>{text}{n !== undefined && <span>{n}</span>}</button>))}</div>;
}

/** Formulaire d'un panneau : l'erreur reste à côté du bouton. */
export function Form({ live, label, submit, children }: { live: Pick<Live<unknown>, "busy" | "error">; label: string; submit: (f: FormData) => void; children: React.ReactNode }) {
  return (
    <form className="fields" onSubmit={(e) => { e.preventDefault(); submit(new FormData(e.currentTarget)); }}>
      {children}
      {live.error && <p className="msg bad" role="alert">{live.error}</p>}
      <button disabled={live.busy}>{live.busy ? "Enregistrement…" : label}</button>
    </form>
  );
}

/** Photo privée, ouverte avec un lien valable une minute. */
export function Photo({ path, alt }: { path: string; alt: string }) {
  const [state, setState] = useState<{ url?: string; error?: string }>({});
  useEffect(() => {
    let on = true;
    setState({});
    photoUrl(path).then((url) => on && setState({ url }), (e) => on && setState({ error: message(e) }));
    return () => { on = false; };
  }, [path]);
  if (state.url) return <img className="proof" src={state.url} alt={alt} onError={() => setState({ error: "Photo introuvable" })} />;
  return <div className="proof none" role="status"><Icon name="camera" />{state.error ?? "Chargement…"}</div>;
}
