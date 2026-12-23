"use client";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { call } from "@/lib/supabase";
import { day, francs, message } from "@/lib/format";
import Road from "@/app/Road";
import { savedTickets, saveTicket, type Order } from "@/lib/tickets";

const PAYMENT_OPEN = !!process.env.NEXT_PUBLIC_PAYMENT_OPEN;
const STEPS = ["Payé", "Acheté", "Remis"];
const REACHED: Record<string, number> = { pending_payment: 0, paid: 1, confirmed: 2, delivered: 3 };

export default function OrderPage() {
  const { token } = useParams<{ token: string }>();
  const [order, setOrder] = useState<Order | null>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const o = await call<Order | null>("get_order", { p_token: token });
      if (o) saveTicket(token, o);
      setOrder(o); setError("");
    } catch (e) {
      // Sans réseau : dernière version connue sur ce téléphone.
      setOrder((now) => now ?? savedTickets().find((t) => t.token === token)?.order);
      setError(message(e));
    }
  }, [token]);
  useEffect(() => { load(); const t = setInterval(load, 10000); return () => clearInterval(t); }, [load]);

  async function pay() {
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/pay", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) });
      if (!res.ok) throw new Error((await res.json()).error);
      await load();
    } catch (e) { setError(message(e)); }
    setBusy(false);
  }

  if (order === null) return <div className="empty"><Road moving={false} /><h1>Commande introuvable</h1><Link className="button" href="/">Réserver un ticket</Link></div>;
  if (!order) return error ? <p className="msg bad" role="alert">{error}</p> : <div className="ticket skeleton" style={{ height: 420 }} role="status" aria-label="Chargement" />;
  const reached = REACHED[order.status];

  return (
    <>
      {error && <p className="msg bad" role="alert">{error}</p>}
      <div aria-live="polite">
        {order.status === "pending_payment" && <p className="msg warn">À payer dans les 10 minutes.</p>}
        {order.status === "expired" && <p className="msg bad">Délai de paiement dépassé. <Link href="/">Refaire une recherche</Link></p>}
        {order.status === "paid" && <p className="msg warn"><strong>En cours de confirmation.</strong> {order.station_open
          ? "Notre agent achète votre ticket, en général sous 15 minutes."
          : "Notre agent achètera votre ticket à son arrivée à la gare."} Votre place n’est pas encore garantie.</p>}
        {order.status === "confirmed" && <p className="msg good"><strong>Votre ticket est acheté.</strong> Donnez le code à l’agent Kodaticket de la gare pour le récupérer.</p>}
        {order.status === "delivered" && <p className="msg good"><strong>Ticket remis.</strong> Bon voyage !</p>}
        {order.status === "refund_due" && <p className="msg bad"><strong>Remboursement en cours</strong> de {francs(order.total)}. Motif : {order.refund_reason}.</p>}
        {order.status === "refunded" && <p className="msg good"><strong>Remboursé :</strong> {francs(order.total)}.</p>}
      </div>

      {order.status === "paid" && <Road />}
      <article className="ticket">
        <header><span>{order.company}</span><span>{order.reference}</span></header>
        <div className="route"><div><span className="hour">{order.time}</span>{order.from}</div><img src="/images/bus.svg" alt="vers" width={92} height={42} /><div>{order.to}<span className="soft small">{day(order.date)}</span></div></div>
        <div className="tear" />
        {reached !== undefined && <ol className="progress">{STEPS.map((s, i) => <li key={s} className={i < reached ? "done" : ""} aria-current={i === reached - 1 ? "step" : undefined}>{s}</li>)}</ol>}
        {order.pickup_code && <div className="pickup"><span>Code de retrait</span><div className="code">{order.pickup_code}</div>
          <p className="small">Ne le donnez qu’au moment de recevoir votre ticket.</p></div>}
        <dl>
          <dt>Voyageur</dt><dd>{order.name}</dd>
          <dt>Gare</dt><dd>{order.station}</dd>
          {order.ticket_number && <><dt>Ticket</dt><dd>{order.ticket_number}</dd></>}
          {order.seat && <><dt>Place</dt><dd>{order.seat}</dd></>}
          <dt className="total">Total</dt><dd className="total">{francs(order.total)}</dd>
        </dl>
        {order.status === "pending_payment" && (PAYMENT_OPEN ? (
          <div className="pay">
            <p className="small soft">Paiement simulé : aucun argent n’est prélevé. Kodaticket ne vous demandera jamais votre code secret.</p>
            <button onClick={pay} disabled={busy}>{busy ? "Paiement…" : `Simuler le paiement de ${francs(order.total)}`}</button>
          </div>
        ) : <p className="msg warn pay">Le paiement en ligne n’est pas encore ouvert.</p>)}
      </article>
      <p className="small soft">Ce ticket est gardé dans <Link href="/mes-tickets">Mes tickets</Link> sur ce téléphone. Ne partagez pas le lien de cette page : il montre votre code.</p>
    </>
  );
}
