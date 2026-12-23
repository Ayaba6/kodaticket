import test, { before } from "node:test";
import assert from "node:assert/strict";
import { createDb, seedDemo, rpc } from "../demo/db.mjs";

const ADMIN = "d0000000-0000-4000-8000-000000000003", SAHEL = "c0000000-0000-4000-8000-000000000001";
let db, client;
const user = (u) => (n, a) => rpc(db, "authenticated", u, n, a);
const server = (n, a) => rpc(db, "service_role", null, n, a);
const create = async (role, company, by) => {
  const u = (await db.query("insert into auth.users default values returning id")).rows[0].id;
  await server("create_profile", { p_id: u, p_name: "Nouveau", p_role: role, p_station: null, p_by: by, p_company: company });
  return u;
};
before(async () => { db = await createDb(); await seedDemo(db); client = await create("company", SAHEL, ADMIN); });

test("mot de passe provisoire : la base bloque tout jusqu'au changement", async () => {
  assert.equal((await user(client)("my_profile")).must_change_password, true);
  await assert.rejects(user(client)("partner_dashboard"), /mot de passe provisoire/);
  await server("note_password", { p_id: client, p_by: client, p_provisional: false });
  assert.equal((await user(client)("partner_dashboard")).stations.length, 2);
});

test("un nouveau mot de passe provisoire bloque aussi les sessions ouvertes", async () => {
  await server("note_password", { p_id: client, p_by: ADMIN, p_provisional: true });
  await assert.rejects(user(client)("partner_dashboard"), /mot de passe provisoire/);
});

test("un second administrateur doit aussi changer le sien", async () => {
  const other = await create("admin", null, ADMIN);
  assert.equal(await server("is_active_admin", { p_id: other }), false);
  await assert.rejects(user(other)("admin_catalog"), /mot de passe provisoire/);
});

test("personne ne lève le blocage depuis le navigateur", async () => {
  const args = { p_id: client, p_by: client, p_provisional: false };
  await assert.rejects(user(client)("note_password", args), /permission denied/);
  await assert.rejects(rpc(db, "anon", null, "note_password", args), /permission denied/);
});

test("le premier super administrateur n'est pas bloqué", async () => {
  assert.equal(await server("is_active_admin", { p_id: await create("admin", null, null) }), true);
});
