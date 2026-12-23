import test, { before } from "node:test";
import assert from "node:assert/strict";
import { createDb, seedDemo, rpc } from "../demo/db.mjs";
import { phoneDigits, phoneLogin, showPhone } from "../lib/phone.ts";

const id = (n) => `d0000000-0000-4000-8000-00000000000${n}`;
const GARE = "a0000000-0000-4000-8000-000000000001", month = new Date().toISOString().slice(0, 10);
let db, other;
const as = (u) => (n, a) => rpc(db, "authenticated", u, n, a);
const server = (n, a) => rpc(db, "service_role", null, n, a);
const agent = as(id(1));
before(async () => {
  db = await createDb(); await seedDemo(db);
  other = (await db.query("insert into auth.users default values returning id")).rows[0].id;
  await server("create_profile", { p_id: other, p_name: "Second", p_role: "agent", p_station: GARE, p_by: id(3), p_phone: "76000000" });
  await server("note_password", { p_id: other, p_by: other, p_provisional: false });
  const { rows } = await db.query(`insert into orders (reference, schedule_id, station_id, travel_date, passenger_name, phone, price, service_fee, company_commission, status, ticket_number)
    select 'KT-H' || lpad(g::text, 3, '0'), s.id, s.station_id, current_date, case when g = 1 then 'Awa Ouédraogo' else 'Client ' || g end, '70000000', 1000, 250, 250, 'confirmed', 'T' || g
    from generate_series(1, 60) g, (select * from schedules where station_id = $1 limit 1) s returning id, reference`, [GARE]);
  for (const o of rows) await db.query("insert into audit_log (actor, action, target) values ($1, 'ticket_achete', $2)", [id(1), o.id]);
  await db.query("insert into audit_log (actor, action, target) values ($1, 'ticket_remis', $2)", [id(1), rows[0].id]);
  await db.query("insert into audit_log (at, actor, action, target) values (now() - interval '2 months', $1, 'ticket_achete', $2)", [id(1), rows[1].id]);
  await db.query("insert into audit_log (actor, action, target, details) select $1, 'car_complet', id, '{\"date\":\"2026-01-02\"}' from schedules limit 1", [id(1)]);
});

test("numéro : formes acceptées et refusées", () => {
  for (const v of ["70112233", "70 11 22 33", "+226 70 11 22 33", "0022670112233"]) assert.equal(phoneDigits(v), "70112233");
  for (const v of ["7011223", "701122334", "", null, "a@b.c"]) assert.equal(phoneDigits(v), null);
  assert.equal(showPhone("70112233"), "70 11 22 33");
  assert.match(phoneLogin("70112233"), /\.invalid$/);
});

test("historique : totaux du mois, pages de 50, rien en double", async () => {
  const a = await agent("agent_history", { p_month: month });
  assert.deepEqual([a.rows.length, a.more, a.delivered, a.days.length, a.days[0].tickets, a.days[0].spent], [50, true, 1, 1, 60, 60000]);
  const b = await agent("agent_history", { p_month: month, p_before: a.rows.at(-1).id });
  assert.deepEqual([b.rows.length, b.more], [12, false]);
  assert.equal(new Set([...a.rows, ...b.rows].map((r) => r.id)).size, 62);
});

test("historique : recherche sans accent, filtre et car complet", async () => {
  const s = await agent("agent_history", { p_month: month, p_search: "ouedraogo" });
  assert.deepEqual(s.rows.map((r) => r.action), ["ticket_remis", "ticket_achete"]);
  const f = await agent("agent_history", { p_month: month, p_kind: "car_complet" });
  assert.equal(f.rows[0].date, "2026-01-02");
  assert.ok(f.rows[0].to);
});

test("historique : chacun ne voit que le sien", async () => {
  assert.equal((await as(other)("agent_history", { p_month: month })).rows.length, 0);
  for (const n of [2, 3, 4, 5]) await assert.rejects(as(id(n))("agent_history", { p_month: month }), /Accès refusé/);
  await assert.rejects(rpc(db, "anon", null, "agent_history", { p_month: month }), /permission denied/);
});

test("numéro : unique, réservé aux agents et au serveur", async () => {
  assert.equal(await server("set_agent_phone", { p_id: other, p_phone: "76000001", p_by: id(3) }), "76000000");
  assert.equal((await as(other)("my_profile")).phone, "76000001");
  await assert.rejects(server("set_agent_phone", { p_id: id(1), p_phone: "76000001", p_by: id(3) }), /déjà utilisé/);
  await assert.rejects(server("set_agent_phone", { p_id: id(2), p_phone: "76000002", p_by: id(3) }), /Agent introuvable/);
  await assert.rejects(server("set_agent_phone", { p_id: other, p_phone: "12", p_by: id(3) }), /check/);
  await assert.rejects(as(id(3))("set_agent_phone", { p_id: other, p_phone: "76000003", p_by: id(3) }), /permission denied/);
});
