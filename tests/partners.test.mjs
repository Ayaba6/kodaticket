import test, { before } from "node:test";
import assert from "node:assert/strict";
import { createDb, seedDemo, rpc } from "../demo/db.mjs";

const id = (n) => `d0000000-0000-4000-8000-00000000000${n}`;
const OUAGA = "a0000000-0000-4000-8000-000000000001", EST = "a0000000-0000-4000-8000-000000000002";
const SAHEL = "c0000000-0000-4000-8000-000000000001";
let db, tomorrow, mine, theirs, bobo;
const user = (u) => (n, a) => rpc(db, "authenticated", u, n, a);
const admin = user(id(3)), company = user(id(4)), station = user(id(5));

before(async () => {
  db = await createDb();
  await seedDemo(db);
  tomorrow = (await db.query("select (local_now()::date + 1)::text d")).rows[0].d;
  const one = async (st) => (await db.query("select id from schedules where station_id = $1 order by departure_time limit 1", [st])).rows[0].id;
  [mine, theirs, bobo] = [await one(OUAGA), await one(EST), await one("a0000000-0000-4000-8000-000000000003")];
  for (const [s, phone, name] of [[mine, "70000001", "Client Sahel"], [theirs, "70000002", "Client Faso"], [bobo, "70000003", "Client Bobo"]]) {
    const token = await rpc(db, "anon", null, "create_order", { p_schedule: s, p_date: tomorrow, p_name: name, p_phone: phone });
    const { total } = await rpc(db, "anon", null, "get_order", { p_token: token });
    await rpc(db, "service_role", null, "confirm_payment", { p_token: token, p_provider: "t", p_ref: phone, p_amount: total });
  }
});

test("une compagnie voit toutes ses gares, et elles seules", async () => {
  const d = await company("partner_dashboard");
  assert.deepEqual(d.stations.map((s) => s.city).sort(), ["Bobo-Dioulasso", "Ouagadougou"]);
  assert.deepEqual(d.orders.map((o) => o.name).sort(), ["Client Bobo", "Client Sahel"]);
  assert.ok(!d.schedules.some((s) => s.id === theirs));
});

test("une gare ne voit qu'elle-même", async () => {
  const d = await station("partner_dashboard");
  assert.deepEqual(d.stations.map((s) => s.id), [OUAGA]);
  assert.deepEqual(d.orders.map((o) => o.name), ["Client Sahel"]);
  assert.ok(!d.schedules.some((s) => s.id === bobo));
});

test("les téléphones et codes de retrait ne sont pas transmis aux clients", async () => {
  assert.doesNotMatch(JSON.stringify(await company("partner_dashboard")), /phone|pickup|7000000/);
});

test("un client ne modifie que son périmètre", async () => {
  for (const [who, target, st] of [[company, theirs, EST], [station, bobo, "a0000000-0000-4000-8000-000000000003"]]) {
    await assert.rejects(who("partner_update_schedule", { p_id: target, p_price: 1, p_active: false }), /Accès refusé/);
    await assert.rejects(who("partner_set_departure", { p_schedule: target, p_date: tomorrow, p_open: false }), /Accès refusé/);
    await assert.rejects(who("partner_add_schedule", { p_station: st, p_destination: "Banfora", p_time: "09:00", p_price: 100 }), /Accès refusé/);
  }
  await company("partner_update_schedule", { p_id: bobo, p_price: 8500, p_active: true });
  await station("partner_add_schedule", { p_station: OUAGA, p_destination: "Banfora", p_time: "09:00", p_price: 9000 });
  const added = await db.query("select service_fee, company_commission from schedules where destination = 'Banfora'");
  assert.deepEqual(added.rows, [{ service_fee: 250, company_commission: 250 }]);
});

test("fermer puis rouvrir un départ", async () => {
  const book = () => rpc(db, "anon", null, "create_order", { p_schedule: mine, p_date: tomorrow, p_name: "Autre Client", p_phone: "70000009" });
  await station("partner_set_departure", { p_schedule: mine, p_date: tomorrow, p_open: false });
  await assert.rejects(book(), /complet/);
  await station("partner_set_departure", { p_schedule: mine, p_date: tomorrow, p_open: true });
  await book();
});

test("les clients n'ont aucun accès aux outils Kodaticket", async () => {
  for (const who of [company, station]) {
    for (const f of ["admin_catalog", "supervisor_dashboard", "agent_dashboard"]) await assert.rejects(who(f), /Accès refusé/);
    await assert.rejects(who("set_company_active", { p_id: SAHEL, p_active: true }), /Accès refusé/);
    await assert.rejects(who("partner_stations"), /permission denied/);
    await assert.rejects(who("create_profile", { p_id: id(4), p_name: "x", p_role: "admin", p_station: null, p_by: null }), /permission denied/);
  }
  await assert.rejects(rpc(db, "anon", null, "partner_dashboard"), /permission denied/);
  for (const n of [1, 2, 3]) await assert.rejects(user(id(n))("partner_dashboard"), /Accès refusé/);
});

test("un compte client doit avoir un périmètre valide", async () => {
  const make = (role, st, co) => db.transaction(async (tx) => {
    const u = (await tx.query("insert into auth.users default values returning id")).rows[0].id;
    await tx.query("select create_profile($1, 'Test', $2, $3, null, $4)", [u, role, st, co]);
  });
  await assert.rejects(make("company", null, null), /profiles_scope_check/);
  await assert.rejects(make("station", null, null), /profiles_scope_check/);
  await assert.rejects(make("supervisor", null, SAHEL), /profiles_scope_check/);
  await make("company", null, SAHEL);
});

test("compagnie suspendue : ventes arrêtées et comptes bloqués", async () => {
  await admin("set_company_active", { p_id: SAHEL, p_active: false });
  await assert.rejects(company("partner_dashboard"), /suspendu/);
  await assert.rejects(station("partner_dashboard"), /suspendu/);
  assert.equal(await company("my_profile"), null);
  assert.equal((await rpc(db, "anon", null, "list_places")).companies.length, 1);
  await admin("set_company_active", { p_id: SAHEL, p_active: true });
  assert.equal((await company("partner_dashboard")).stations.length, 2);
});
