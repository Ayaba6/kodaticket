export type Order = {
  reference: string; status: string; company: string; station: string; from: string; to: string; date: string; time: string;
  name: string; price: number; fee: number; total: number; station_open: boolean;
  ticket_number: string | null; seat: string | null; pickup_code: string | null; refund_reason: string | null;
};
export type Saved = { token: string; order: Order };
const KEY = "kodaticket.tickets";

/** Tickets gardés sur ce téléphone, lisibles même sans réseau. */
export function savedTickets(): Saved[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}
const write = (list: Saved[]) => { try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 30))); } catch { /* stockage plein ou refusé */ } };
export function saveTicket(token: string, order: Order) {
  const list = savedTickets(), i = list.findIndex((t) => t.token === token);
  if (i >= 0) list[i] = { token, order }; else list.unshift({ token, order });
  write(list);
}
export const forgetTicket = (token: string) => write(savedTickets().filter((t) => t.token !== token));

export const STATUS: Record<string, [string, string]> = {
  pending_payment: ["À payer", "warn"], expired: ["Expirée", ""], paid: ["En cours de confirmation", "warn"],
  confirmed: ["Ticket acheté", "good"], delivered: ["Ticket remis", ""], refund_due: ["Remboursement en cours", "bad"], refunded: ["Remboursé", ""],
};
