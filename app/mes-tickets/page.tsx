"use client";
import { useEffect, useState } from "react";
import { call } from "@/lib/supabase";
import { day } from "@/lib/format";
import Road from "@/app/Road";
import { forgetTicket, savedTickets, saveTicket, STATUS, type Order, type Saved } from "@/lib/tickets";

export default function MyTickets() {
  const [list, setList] = useState<Saved[]>();
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const saved = savedTickets();
    setList(saved);
    Promise.all(saved.map(async (t) => { const o = await call<Order | null>("get_order", { p_token: t.token }); if (o) saveTicket(t.token, o); }))
      .then(() => setOffline(false), () => setOffline(true)).then(() => setList(savedTickets()));
  }, []);

  if (!list) return <div className="ticket skeleton" style={{ height: 160 }} role="status" aria-label="Chargement" />;
  if (list.length === 0) return (
    <div className="empty"><Road />
      <h1>Aucun ticket sur ce téléphone</h1><p className="soft">Vos réservations apparaîtront ici, même sans réseau.</p>
      <a className="button" href="/">Réserver un ticket</a>
      <p className="other">Vous avez déjà payé ? <a href="/retrouver">Retrouver mon ticket</a></p></div>
  );
  return (
    <>
      <h1>Mes tickets</h1>
      {offline && <p className="msg warn">Pas de réseau. Voici les dernières informations connues.</p>}
      {list.map(({ token, order: o }) => {
        const [label, kind] = STATUS[o.status] ?? [o.status, ""];
        return (
          <article key={token} className="ticket mini">
            <header><span>{o.company}</span><span>{o.reference}</span></header>
            <div className="route"><div><span className="hour">{o.time}</span>{o.from}</div><img src="/images/bus.svg" alt="vers" width={74} height={34} /><div>{o.to}<span className="soft small">{day(o.date)}</span></div></div>
            <div className="tear" />
            <div className="row bottom"><span className={`tag ${kind}`}>{label}</span>{o.pickup_code && <span>Code <strong className="hour">{o.pickup_code}</strong></span>}</div>
            <div className="row bottom">
              <a className="button" href={`/commande/${token}`}>Ouvrir</a>
              <button className="alt" onClick={() => {
                if (confirm("Retirer ce ticket de ce téléphone ? La commande n'est pas annulée, mais vous ne pourrez plus voir le code ici.")) { forgetTicket(token); setList(savedTickets()); }
              }}>Retirer</button></div>
          </article>
        );
      })}
      <p className="other">Il manque un ticket ? <a href="/retrouver">Retrouver mon ticket</a></p>
    </>
  );
}
