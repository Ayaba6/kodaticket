import test, { before } from "node:test";
import assert from "node:assert/strict";
import { createDb, seedDemo, rpc } from "../demo/db.mjs";
import { seedHistory } from "../demo/history.mjs";

const id = (n) => `d0000000-0000-4000-8000-00000000000${n}`;
const call = (u, n, a) => rpc(db, u ? "authenticated" : "anon", u, n, a);
let db;
before(async () => { db = await createDb(); await seedDemo(db); await seedHistory(db); });

test("statistiques et journal réservés au super administrateur", async () => {
  await assert.rejects(call(null, "admin_overview", { p_days: 30 }), /permission denied/);
  await assert.rejects(call(null, "admin_journal"), /permission denied/);
  for (const n of [1, 2, 4, 5]) {
    await assert.rejects(call(id(n), "admin_overview", { p_days: 30 }), /Accès refusé/);
    await assert.rejects(call(id(n), "admin_journal"), /Accès refusé/);
  }
});

test("les totaux correspondent aux commandes", async () => {
  for (const days of [7, 30, 90]) {
    const o = await call(id(3), "admin_overview", { p_days: days });
    assert.equal(o.series.length, days);
    const sum = (k) => o.series.reduce((n, d) => n + d[k], 0);
    const direct = async (from, to) => (await db.query(`select count(*)::int tickets, coalesce(sum(price + service_fee), 0)::int collected, coalesce(sum(service_fee + company_commission), 0)::int margin
      from orders where status in ('confirmed', 'delivered') and (confirmed_at at time zone 'UTC')::date between local_now()::date - $1::int and local_now()::date - $2::int`, [from, to])).rows[0];
    assert.deepEqual({ tickets: sum("tickets"), collected: sum("collected"), margin: sum("margin") }, await direct(days - 1, 0));
    assert.deepEqual(o.previous, await direct(2 * days - 1, days));
    assert.equal(o.companies.reduce((n, c) => n + c.tickets, 0), sum("tickets"));
    assert.equal(o.series.at(-1).tickets, (await call(id(3), "supervisor_dashboard")).today.tickets);
  }
  await assert.rejects(call(id(3), "admin_overview", { p_days: 5000 }), /Période/);
});

test("le journal nomme l'auteur et la cible", async () => {
  await call(id(3), "add_company", { p_name: "Compagnie Test" });
  const [last] = await call(id(3), "admin_journal");
  assert.deepEqual([last.actor, last.action, last.target], ["Admin Démo", "compagnie_ajoutee", "Compagnie Test"]);
});
