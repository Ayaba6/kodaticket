import { randomUUID } from "node:crypto";
import { serviceClient } from "@/lib/server";

// Paiement SIMULÉ. À l'étape 2, cette route ouvrira la page de l'agrégateur et une
// route de notification vérifiera la transaction avant d'appeler confirm_payment.
export async function POST(req: Request) {
  if (process.env.PAYMENT_MODE !== "simulation") {
    return Response.json({ error: "Paiement non configuré" }, { status: 503 });
  }
  const { token } = await req.json().catch(() => ({}));
  if (typeof token !== "string") return Response.json({ error: "Commande invalide" }, { status: 400 });
  const db = serviceClient();
  const { data: order } = await db.rpc("get_order", { p_token: token });
  if (!order) return Response.json({ error: "Commande introuvable" }, { status: 404 });
  if (order.status !== "pending_payment") return Response.json({ error: "Cette commande n'est plus à payer" }, { status: 409 });
  const { data, error } = await db.rpc("confirm_payment", {
    p_token: token, p_provider: "simulation", p_ref: randomUUID(), p_amount: order.total,
  });
  if (error) return Response.json({ error: "Paiement non enregistré" }, { status: 400 });
  return Response.json({ status: data });
}
