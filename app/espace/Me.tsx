"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/app/icons";
import Sheet from "@/app/Sheet";
import { clock, day, francs, isoDay, message } from "@/lib/format";
import { showPhone } from "@/lib/phone";
import { call } from "@/lib/supabase";
import type { Account } from "./console/Shell";
import { Empty, Filters, initials, Loading, plural, Search, Tag, useUi } from "./console/ui";
import Password from "./Password";

type Kind = "ticket_achete" | "ticket_remis" | "car_complet";
type Row = { id: number; at: string; action: Kind; reference: string | null; name: string | null; price: number | null; ticket_number: string | null; seat: string | null; status: string | null; to: string; time: string; date: string };
type Page = { rows: Row[]; more: boolean; since: string | null; delivered: number; days: { date: string; tickets: number; spent: number }[] };
const KINDS: Record<Kind, [string, string]> = { ticket_achete: ["Acheté", "good"], ticket_remis: ["Remis", ""], car_complet: ["Car complet", "warn"] };
const STATUS: Record<string, string> = { confirmed: "Attend le voyageur", delivered: "Remis au voyageur", refund_due: "À rembourser", refunded: "Remboursé" };

const monthName = (m: string) => { const t = new Date(`${m}-01T00:00:00Z`).toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }); return t[0].toUpperCase() + t.slice(1); };
const shift = (m: string, by: number) => { const d = new Date(`${m}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + by); return d.toISOString().slice(0, 7); };

export function History() {
  const now = isoDay().slice(0, 7);
  const [month, setMonth] = useState(now);
  const [kind, setKind] = useState<"all" | Kind>("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState<Page>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [again, setAgain] = useState(0);
  const [open, setOpen] = useState<Row>();
  const turn = useRef(0);
  const args = { p_month: `${month}-01`, p_kind: kind === "all" ? null : kind, p_search: query };
  const key = JSON.stringify(args);

  // On attend la fin de la frappe ; une réponse dépassée n'écrase jamais la dernière.
  useEffect(() => {
    const mine = ++turn.current;
    setBusy(true); setError("");
    const t = setTimeout(() => call<Page>("agent_history", JSON.parse(key))
      .then((p) => { if (mine === turn.current) setPage(p); }, (e) => { if (mine === turn.current) setError(message(e)); })
      .finally(() => { if (mine === turn.current) setBusy(false); }), 250);
    return () => clearTimeout(t);
  }, [key, again]);

  const more = async () => {
    const mine = ++turn.current;
    setBusy(true); setError("");
    try {
      const next = await call<Page>("agent_history", { ...args, p_before: page!.rows.at(-1)!.id });
      if (mine === turn.current) setPage({ ...next, rows: [...page!.rows, ...next.rows] });
    } catch (e) { if (mine === turn.current) setError(message(e)); }
    if (mine === turn.current) setBusy(false);
  };

  const failed = error && <p className="msg bad" role="alert">{error} <button className="link" onClick={() => setAgain((n) => n + 1)}>Réessayer</button></p>;
  if (!page) return failed || <Loading />;
  const bought = page.days.reduce((n, d) => n + d.tickets, 0), spent = page.days.reduce((n, d) => n + d.spent, 0);
  const dates = [...new Set(page.rows.map((r) => r.at.slice(0, 10)))];
  return (
    <>
      {failed}
      <section className="ledger" aria-busy={busy}>
        <div className="month"><button aria-label="Mois précédent" disabled={!page.since || month <= page.since.slice(0, 7)} onClick={() => setMonth(shift(month, -1))}><Icon name="arrow" size={20} /></button>
          <h2 aria-live="polite">{monthName(month)}</h2><button aria-label="Mois suivant" disabled={month >= now} onClick={() => setMonth(shift(month, 1))}><Icon name="arrow" size={20} /></button></div>
        <p className="sum"><span>Dépensé au guichet</span><strong>{francs(spent)}</strong></p>
        <p><span>Achetés</span><strong>{bought}</strong></p><p><span>Remis</span><strong>{page.delivered}</strong></p>
      </section>
      <div className="bar"><Search value={query} onChange={setQuery} label="Voyageur, ticket ou référence" />
        <Filters label="Type d’opération" value={kind} onChange={setKind} items={[["all", "Tout"], ["ticket_achete", "Achetés"], ["ticket_remis", "Remis"], ["car_complet", "Cars complets"]]} /></div>
      {page.rows.length === 0 && <section className="panel"><Empty icon="list" title={query || kind !== "all" ? "Aucune opération ne correspond" : "Aucune opération ce mois-ci"}>Vos achats et vos remises s’affichent ici.</Empty></section>}
      {dates.map((d) => { const total = page.days.find((x) => x.date === d); return (
        <section key={d} className="panel"><header><h2>{d === isoDay() ? "Aujourd’hui" : day(d)}</h2>{total && <p className="soft">{plural(total.tickets, "achat")}, {francs(total.spent)}</p>}</header>
          <ul className="lines">{page.rows.filter((r) => r.at.startsWith(d)).map((r) => (
            <li key={r.id} className="press"><i className={`dot ${KINDS[r.action][1]}`} /><p><button className="cover" onClick={() => setOpen(r)}>{r.name ?? `${r.time} vers ${r.to}`}</button><span>{KINDS[r.action][0]}{r.name && `, ${r.time} vers ${r.to}`}</span></p>
              <p className="end">{r.action === "ticket_achete" && <strong>{francs(r.price!)}</strong>}<span>{clock(r.at).split(/[,à]\s*/).pop()}</span></p></li>))}</ul></section>); })}
      {page.more && <button className="alt wide-btn" disabled={busy} onClick={more}>{busy ? "Chargement…" : "Voir plus"}</button>}
      {open && <Sheet title={open.name ?? "Car complet"} onClose={() => setOpen(undefined)}>
        <div className="tags"><Tag kind={KINDS[open.action][1]}>{KINDS[open.action][0]}</Tag></div>
        <dl><dt>Le</dt><dd>{clock(open.at)}</dd><dt>Départ</dt><dd>{open.time} vers {open.to}, {day(open.date)}</dd>
          {open.reference && <><dt>Référence</dt><dd>{open.reference}</dd></>}{open.ticket_number && <><dt>Ticket</dt><dd>{open.ticket_number}{open.seat && `, place ${open.seat}`}</dd></>}
          {open.status && <><dt>Maintenant</dt><dd>{STATUS[open.status] ?? open.status}</dd></>}{open.price !== null && <><dt className="total">Prix au guichet</dt><dd className="total">{francs(open.price)}</dd></>}</dl>
      </Sheet>}
    </>
  );
}

export function Me({ account: { profile, reload, signOut } }: { account: Account }) {
  const [changing, setChanging] = useState(false);
  const { notify } = useUi();
  return (
    <>
      <section className="badge"><span className="avatar" aria-hidden="true">{initials(profile.name)}</span><div><h2>{profile.name}</h2><p>Agent Kodaticket</p></div></section>
      <section className="panel"><dl><dt>Numéro de connexion</dt><dd>{profile.phone ? showPhone(profile.phone) : "Connexion par e-mail"}</dd><dt>Gare</dt><dd>{profile.station}, {profile.city}</dd><dt>Compagnie</dt><dd>{profile.company}</dd></dl>
        <p className="soft foot">Une erreur, ou un nouveau numéro ? Prévenez Kodaticket : vous ne pouvez pas modifier ces informations vous-même.</p></section>
      <nav className="menu" aria-label="Mon compte">
        <a href="#historique"><Icon name="list" /><span>Mon historique</span><Icon name="arrow" size={18} /></a>
        <button onClick={() => setChanging(true)}><Icon name="key" /><span>Changer mon mot de passe</span><Icon name="arrow" size={18} /></button>
        <button className="leave" onClick={signOut}><Icon name="out" /><span>Se déconnecter</span></button>
      </nav>
      {changing && <Sheet title="Mon mot de passe" onClose={() => setChanging(false)}>
        <Password forced={false} onDone={async () => { await reload(); setChanging(false); notify("Mot de passe changé. Vos autres appareils sont déconnectés."); }} /></Sheet>}
    </>
  );
}
