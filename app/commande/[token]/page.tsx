"use client";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { call } from "@/lib/supabase";
import { day, francs, message } from "@/lib/format";

type Order = {
  reference: string; status: string; company: string; station: string; from: string; to: string; date: string; time: string;
  name: string; price: number; fee: number; total: number; station_open: boolean;
  ticket_number: string | null; seat: string | null; pickup_code: string | null; refund_reason: string | null;
};

export default function OrderPage() {
  const { token } = useParams<{ token: string }>();
  const [order, setOrder] = useState<Order | null>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setOrder(await call<Order | null>("get_order", { p_token: token })); setError(""); }
    catch (e) { setError(message(e)); }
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

  if (order === null) return <><h1>Commande introuvable</h1><Link href="/">Retour à la recherche</Link></>;
  if (!order) return error ? <p className="msg bad" role="alert">{error}</p> : <p>Chargement…</p>;

  return (
    <>
      <h1>Commande {order.reference}</h1>
      {error && <p className="msg bad" role="alert">{error}</p>}
      <div aria-live="polite">
        {order.status === "pending_payment" && <p className="msg warn">À payer dans les 10 minutes.</p>}
        {order.status === "expired" && <p className="msg bad">Délai de paiement dépassé. <Link href="/">Refaire une recherche</Link></p>}
        {order.status === "paid" && <p className="msg warn"><strong>En cours de confirmation.</strong> {order.station_open
          ? "Notre agent achète votre ticket, en général sous 15 minutes."
          : "Notre agent achètera votre ticket à son arrivée à la gare."} Votre place n’est pas encore garantie.</p>}
        {order.status === "confirmed" && <p className="msg good"><strong>Votre ticket est acheté.</strong> Donnez ce code à l’agent Kodaticket de la gare pour le récupérer.</p>}
        {order.status === "delivered" && <p className="msg good"><strong>Ticket remis.</strong> Bon voyage !</p>}
        {order.status === "refund_due" && <p className="msg bad"><strong>Remboursement en cours</strong> de {francs(order.total)}. Motif : {order.refund_reason}.</p>}
        {order.status === "refunded" && <p className="msg good"><strong>Remboursé :</strong> {francs(order.total)}.</p>}
      </div>
      <div className="card">
        {order.pickup_code && <div><span className="soft small">Code de retrait</span><div className="code">{order.pickup_code}</div>
          <p className="small soft">Ne le donnez qu’au moment de recevoir votre ticket.</p></div>}
        <dl>
          <dt>Voyageur</dt><dd>{order.name}</dd>
          <dt>Compagnie</dt><dd>{order.company}</dd>
          <dt>Trajet</dt><dd>{order.from} – {order.to}</dd>
          <dt>Départ</dt><dd>{day(order.date)} à {order.time}</dd>
          <dt>Gare</dt><dd>{order.station}</dd>
          {order.ticket_number && <><dt>Ticket</dt><dd>{order.ticket_number}</dd></>}
          {order.seat && <><dt>Place</dt><dd>{order.seat}</dd></>}
          <dt>Total</dt><dd>{francs(order.total)}</dd>
        </dl>
        {order.status === "pending_payment" && (
          <div className="stub grid">
            <p className="small soft">Paiement simulé : aucun argent n’est prélevé. Kodaticket ne vous demandera jamais votre code secret.</p>
            <button onClick={pay} disabled={busy}>{busy ? "Paiement…" : `Simuler le paiement de ${francs(order.total)}`}</button>
          </div>
        )}
      </div>
      <p className="small soft">Gardez le lien de cette page : il permet de retrouver votre code. Ne le partagez pas.</p>
    </>
  );
}
