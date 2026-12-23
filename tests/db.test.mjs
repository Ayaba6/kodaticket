import test, { before } from "node:test";
import assert from "node:assert/strict";
import { createDb, seedDemo, rpc, as } from "../demo/db.mjs";

const AGENT = "d0000000-0000-4000-8000-000000000001";
const SUP = "d0000000-0000-4000-8000-000000000002";
const ADMIN = "d0000000-0000-4000-8000-000000000003";
const GARE = { p_lat: 12.3714, p_lng: -1.5197 };
const LOIN = { p_lat: 12.42, p_lng: -1.5197 };

let db, schedule, tomorrow;
const anon = (n, a) => rpc(db, "anon", null, n, a);
const user = (id) => (n, a) => rpc(db, "authenticated", id, n, a);
const server = (n, a) => rpc(db, "service_role", null, n, a);
const agent = user(AGENT), sup = user(SUP), admin = user(ADMIN);
const order = (phone = "70000001") =>
  anon("create_order", { p_schedule: schedule, p_date: tomorrow, p_name: "Awa Test", p_phone: phone });
const pay = (token, ref, amount = 8250) =>
  server("confirm_payment", { p_token: token, p_provider: "test", p_ref: ref, p_amount: amount });
const idOf = async (token) => (await db.query("select id from orders where token = $1", [token])).rows[0].id;
const ticket = (id, n) => agent("confirm_ticket", { p_order: id, p_ticket: n, p_seat: "12", p_photo: `${AGENT}/t.jpg`, ...GARE });

before(async () => {
  db = await createDb();
  await seedDemo(db);
  tomorrow = (await db.query("select (local_now()::date + 1)::text d")).rows[0].d;
  schedule = (await anon("search_departures", { p_from: "Ouagadougou", p_to: "Bobo-Dioulasso", p_date: tomorrow }))
    .find((d) => d.price === 8000).id;
});

test("les tables sont fermées aux visiteurs et au personnel", async () => {
  for (const role of ["anon", "authenticated"])
    for (const t of ["orders", "payments", "agent_days", "profiles", "audit_log"])
      await assert.rejects(as(db, role, AGENT, (tx) => tx.query(`select * from public.${t}`)), /permission denied/);
});

test("seul le serveur confirme un paiement ou crée un profil", async () => {
  const token = await order("70000009");
  const args = { p_token: token, p_provider: "x", p_ref: "x", p_amount: 8250 };
  await assert.rejects(anon("confirm_payment", args), /permission denied/);
  await assert.rejects(admin("confirm_payment", args), /permission denied/);
  await assert.rejects(admin("create_profile", { p_id: AGENT, p_name: "x", p_role: "admin", p_station: null, p_by: ADMIN }), /permission denied/);
  await assert.rejects(anon("log_action", { p_action: "x", p_target: AGENT }), /permission denied/);
});

test("chaque rôle reste dans son espace", async () => {
  await assert.rejects(agent("supervisor_dashboard"), /Accès refusé/);
  await assert.rejects(agent("admin_catalog"), /Accès refusé/);
  await assert.rejects(sup("admin_catalog"), /Accès refusé/);
  await assert.rejects(sup("mark_refunded", { p_order: AGENT, p_reference: "abc" }), /Accès refusé/);
  await assert.rejects(sup("agent_dashboard"), /Accès refusé/);
});

test("pas de commande du jour sans agent présent", async () => {
  const today = (await db.query("select local_now()::date::text d")).rows[0].d;
  await assert.rejects(anon("create_order", { p_schedule: schedule, p_date: today, p_name: "Awa Test", p_phone: "70000002" }),
    /agent absent|trop tard/);
});

test("ouverture loin de la gare : décision du superviseur", async () => {
  const open = (pos, acc = 20) => agent("open_day", { ...pos, p_accuracy: acc });
  assert.equal(await open(LOIN), "pending");
  await assert.rejects(ticket(AGENT, "X1"), /Ouvrez d'abord/);
  await assert.rejects(open(GARE), /déjà ouverte/);
  const { days } = await sup("supervisor_dashboard");
  assert.ok(days[0].distance_m > 5000);
  await sup("review_day", { p_day: days[0].id, p_accept: false });
  assert.equal(await open(GARE, 900), "pending");
  const again = (await sup("supervisor_dashboard")).days.find((d) => d.status === "pending");
  await sup("review_day", { p_day: again.id, p_accept: false });
  assert.equal(await open(GARE), "open");
});

test("paiement : montant exact, une seule fois", async () => {
  const token = await order();
  await assert.rejects(pay(token, "p1", 100), /Montant incorrect/);
  assert.equal(await pay(token, "p1"), "paid");
  assert.equal(await pay(token, "p1"), "paid");
  const other = await order("70000003");
  await assert.rejects(pay(other, "p1"), /déjà utilisée/);
  const n = await db.query("select count(*)::int n from payments where provider_ref = 'p1'");
  assert.equal(n.rows[0].n, 1);
});

test("paiement après expiration : remboursement dû", async () => {
  const token = await order("70000004");
  await db.query("update orders set expires_at = now() - interval '1 minute' where token = $1", [token]);
  assert.equal(await pay(token, "p-late"), "refund_due");
});

test("achat, code de retrait bloqué après 5 erreurs, remise", async () => {
  const token = await order("70000005");
  await pay(token, "p2");
  const id = await idOf(token);
  assert.equal((await anon("get_order", { p_token: token })).pickup_code, null);
  await ticket(id, "T-100");
  await assert.rejects(ticket(id, "T-101"), /déjà traitée/);
  const { pickup_code } = await anon("get_order", { p_token: token });
  assert.match(pickup_code, /^\d{6}$/);
  const wrong = pickup_code === "000000" ? "111111" : "000000";
  for (let i = 0; i < 5; i++) assert.equal((await agent("deliver_order", { p_order: id, p_code: wrong })).ok, false);
  assert.match((await agent("deliver_order", { p_order: id, p_code: pickup_code })).message, /bloqué/);
  await sup("unlock_pickup", { p_order: id });
  assert.equal((await agent("deliver_order", { p_order: id, p_code: pickup_code })).ok, true);
  await assert.rejects(agent("deliver_order", { p_order: id, p_code: pickup_code }), /déjà traitée/);
});

test("un même numéro de ticket ne sert pas deux fois", async () => {
  const token = await order("70000006");
  await pay(token, "p3");
  await assert.rejects(ticket(await idOf(token), "t-100"), /déjà utilisé/);
});

test("car complet : tout le départ passe en remboursement", async () => {
  const token = await order("70000007");
  await pay(token, "p4");
  await agent("mark_full", { p_order: await idOf(token) });
  assert.equal((await anon("get_order", { p_token: token })).status, "refund_due");
  await assert.rejects(order("70000008"), /complet/);
  await admin("mark_refunded", { p_order: await idOf(token), p_reference: "RMB-1" });
  assert.equal((await anon("get_order", { p_token: token })).status, "refunded");
});

test("journée : tickets et dépense comptés, sans selfie ni caisse", async () => {
  const { day, orders } = await agent("agent_dashboard");
  assert.deepEqual([day.tickets, day.spent], [1, 8000]);
  assert.deepEqual(orders.filter((o) => o.status === "delivered").map((o) => o.ticket_number), ["T-100"]);
  await assert.rejects(anon("close_day", GARE), /permission denied/);
  await assert.rejects(anon("open_day", { ...GARE, p_accuracy: 10 }), /permission denied/);
  await agent("close_day", GARE);
  const seen = (await sup("supervisor_dashboard")).days.find((d) => d.status === "closed");
  assert.deepEqual([seen.tickets, seen.spent, seen.close_distance_m], [1, 8000, 0]);
  assert.ok(!Object.keys(seen).some((k) => /selfie|cash/.test(k)));
});

test("journal non modifiable", async () => {
  await assert.rejects(db.query("delete from audit_log"), /ne peut pas être modifié/);
  await assert.rejects(db.query("update audit_log set action = 'x'"), /ne peut pas être modifié/);
});

test("photos : chacun écrit dans son dossier", async () => {
  const put = (id, name) => as(db, "authenticated", id, (tx) =>
    tx.query("insert into storage.objects (bucket_id, name) values ('preuves', $1)", [name]));
  await put(AGENT, `${AGENT}/a.jpg`);
  await assert.rejects(put(AGENT, `${SUP}/a.jpg`), /row-level security/);
  const seen = (id) => as(db, "authenticated", id, async (tx) => (await tx.query("select 1 from storage.objects")).rows.length);
  assert.equal(await seen(SUP), 1);
  assert.equal(await seen("d0000000-0000-4000-8000-0000000000ff"), 0);
});
