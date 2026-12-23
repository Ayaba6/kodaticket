import test, { before } from "node:test";
import assert from "node:assert/strict";
import { createDb, seedDemo, rpc } from "../demo/db.mjs";

const AGENT = "d0000000-0000-4000-8000-000000000001";
let db, token;
const find = (phone, reference) => rpc(db, "anon", null, "find_order", { p_phone: phone, p_reference: reference });
before(async () => {
  db = await createDb(); await seedDemo(db);
  token = (await db.query(`insert into orders (reference, schedule_id, station_id, travel_date, passenger_name, phone, price, service_fee, company_commission, status, paid_at)
    select 'KT-1A0B3C4D', id, station_id, current_date + 1, 'Awa Ouédraogo', '70000001', price, 250, 250, 'paid', now() from schedules
    where station_id = 'a0000000-0000-4000-8000-000000000001' limit 1 returning token`)).rows[0].token;
});

test("numéro et référence exacts, même mal tapés", async () => {
  for (const [p, r] of [["70000001", "KT-1A0B3C4D"], ["+226 70 00 00 01", "kt 1aob3c4d"], ["0022670000001", "IA0B3C4D"]]) assert.deepEqual(await find(p, r), { ok: true, token });
});

test("saisie invalide : message clair, sans compter comme un essai", async () => {
  assert.match((await find("7000", "KT-1A0B3C4D")).message, /8 chiffres/);
  assert.match((await find("70000001", "KT-1A")).message, /incomplète/);
  assert.equal((await db.query("select count(*)::int n from lookup_failures")).rows[0].n, 0);
});

test("10 erreurs bloquent ce numéro une heure, pas les autres", async () => {
  assert.equal((await find("70000002", "KT-1A0B3C4D")).ok, false);
  for (let i = 0; i < 10; i++) assert.match((await find("70000001", `KT-0000000${i}`)).message, /Aucune commande/);
  assert.match((await find("70000001", "KT-1A0B3C4D")).message, /Trop d'essais/);
  assert.match((await find("70000002", "KT-1A0B3C4D")).message, /Aucune commande/);
  await db.query("update lookup_failures set at = now() - interval '61 minutes'");
  assert.equal((await find("70000001", "KT-1A0B3C4D")).ok, true);
});

test("les essais sont illisibles, et l'agent ne reçoit plus la référence", async () => {
  await db.query("insert into agent_days (agent_id, station_id, status, open_lat, open_lng, open_accuracy_m, open_distance_m) values ($1, 'a0000000-0000-4000-8000-000000000001', 'open', 0, 0, 1, 1)", [AGENT]);
  const d = await rpc(db, "authenticated", AGENT, "agent_dashboard", {});
  assert.equal(d.orders.length, 1);
  assert.doesNotMatch(JSON.stringify(d), /KT-/);
  await db.query("insert into audit_log (actor, action, target) select $1, 'ticket_achete', id from orders", [AGENT]);
  const month = new Date().toISOString().slice(0, 10);
  const h = await rpc(db, "authenticated", AGENT, "agent_history", { p_month: month });
  assert.equal(h.rows.length, 1);
  assert.doesNotMatch(JSON.stringify(h), /KT-/);
  assert.equal((await rpc(db, "authenticated", AGENT, "agent_history", { p_month: month, p_search: "KT-1A" })).rows.length, 0);
  for (const role of ["anon", "authenticated"]) await assert.rejects(db.transaction(async (tx) => { await tx.exec(`set local role ${role}`); await tx.query("select * from lookup_failures"); }), /permission denied/);
});
