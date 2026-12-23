"use client";
import { useState } from "react";
import { clock, day, francs } from "@/lib/format";
import { useLive } from "@/lib/useLive";
import { Empty, Loading, matches, plural, Search } from "./ui";

type Line = { id: number; at: string; action: string; actor: string | null; target: string | null; details: Record<string, unknown> };
const ACTIONS: Record<string, [string, string?]> = {
  paiement: ["a reçu un paiement"], double_paiement: ["a reçu un paiement en double", "bad"], remboursement: ["a noté un remboursement", "warn"],
  ouverture: ["a ouvert sa journée"], fermeture: ["a fermé sa journée"], ouverture_acceptee: ["a accepté l’ouverture", "good"], ouverture_refusee: ["a refusé l’ouverture", "bad"],
  ticket_achete: ["a acheté un ticket", "good"], ticket_remis: ["a remis un ticket", "good"], code_errone: ["a saisi un code faux", "warn"], code_debloque: ["a débloqué un code", "warn"], car_complet: ["a signalé un car complet", "warn"],
  compagnie_ajoutee: ["a ajouté une compagnie"], compagnie_suspendue: ["a suspendu une compagnie", "bad"], compagnie_activee: ["a réactivé une compagnie", "good"], gare_ajoutee: ["a ajouté une gare"],
  horaire_ajoute: ["a ajouté un horaire"], horaire_modifie: ["a modifié un horaire"], depart_ferme: ["a fermé un départ", "warn"], depart_rouvert: ["a rouvert un départ"],
  numero_change: ["a changé le numéro d’un agent", "warn"], compte_cree: ["a créé un compte"], compte_active: ["a réactivé un compte", "good"], compte_desactive: ["a désactivé un compte", "bad"],
  mot_de_passe_provisoire: ["a donné un mot de passe provisoire", "warn"], mot_de_passe_change: ["a changé son mot de passe"],
};
function detail({ action, details: d }: Line) {
  const money = (k: string) => francs(Number(d[k]));
  if (action === "fermeture" && "tickets" in d) return `${plural(Number(d.tickets), "ticket")}, ${money("depense")} dépensés`;
  if ("montant" in d) return money("montant");
  if ("prix" in d) return `${money("prix")}${d.actif === false ? ", hors vente" : ""}`;
  if ("distance_m" in d) return `à ${d.distance_m} m de la gare`;
  if ("date" in d) return day(String(d.date));
  if ("ref" in d) return `référence ${d.ref}`;
  return "ticket" in d ? `ticket ${d.ticket}` : "";
}

export default function Journal() {
  const { data, error } = useLive<Line[]>("admin_journal", 30000);
  const [query, setQuery] = useState("");
  if (!data) return <Loading error={error} />;
  const rows = data.filter((l) => matches(query, l.actor, l.target, ACTIONS[l.action]?.[0] ?? l.action));
  const dates = [...new Set(rows.map((l) => l.at.slice(0, 10)))];
  return (
    <>
      {error && <p className="msg bad" role="alert">{error}</p>}
      <div className="bar"><Search value={query} onChange={setQuery} label="Personne, action ou référence" /><p className="soft">200 dernières actions. Personne ne peut les modifier.</p></div>
      {rows.length === 0 && <section className="panel"><Empty icon="list" title={data.length ? "Aucune action ne correspond" : "Le journal est vide"} /></section>}
      {dates.map((d) => <section key={d} className="panel"><header><h2>{day(d)}</h2></header><ul className="lines log">{rows.filter((l) => l.at.startsWith(d)).map((l) => {
        const [text, kind = ""] = ACTIONS[l.action] ?? [l.action];
        return <li key={l.id}><time dateTime={l.at}>{clock(l.at).split(/[,à]\s*/).pop()}</time><i className={`dot ${kind}`} /><p><span><strong>{l.actor ?? "Kodaticket"}</strong> {text}</span><span className="soft">{[l.target, detail(l)].filter(Boolean).join(", ")}</span></p></li>;
      })}</ul></section>)}
    </>
  );
}
