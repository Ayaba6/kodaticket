// Base de démonstration : PostgreSQL embarqué + la vraie migration Supabase.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";

const migrations = new URL("../supabase/migrations/", import.meta.url);

// Ce que Supabase fournit d'office, y compris ses droits par défaut très ouverts.
const supabaseShim = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema storage;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, password text);
create function auth.uid() returns uuid language sql stable as
  $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'sub')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, unique (bucket_id, name));
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
grant usage on schema auth, storage, public to anon, authenticated, service_role;
grant select, insert on storage.objects to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

export async function createDb() {
  const db = new PGlite();
  await db.exec(supabaseShim);
  for (const file of readdirSync(migrations).sort()) {
    const sql = readFileSync(new URL(file, migrations), "utf8");
    await db.exec(sql).catch((e) => {
      throw new Error(`${file}, ligne ${sql.slice(0, Number(e.position) || 0).split("\n").length} : ${e.message}`);
    });
  }
  return db;
}

/** Exécute du SQL avec le rôle et l'identité de l'appelant, comme le fait Supabase. */
export function as(db, role, userId, run) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(userId ? { sub: userId } : {})]);
    await tx.exec(`set local role ${role}`);
    return run(tx);
  });
}

export function rpc(db, role, userId, name, args = {}) {
  const keys = Object.keys(args);
  if (![name, ...keys].every((k) => /^[a-z_][a-z0-9_]*$/.test(k))) throw new Error("Nom invalide");
  const params = keys.map((k, i) => `${k} := $${i + 1}`).join(", ");
  return as(db, role, userId, async (tx) =>
    (await tx.query(`select public.${name}(${params}) as r`, keys.map((k) => args[k]))).rows[0].r);
}

export const DEMO_PASSWORD = "demo1234";

/** Données fictives : compagnies inventées, coordonnées approximatives. */
export async function seedDemo(db) {
  await db.exec(`
    insert into public.companies (id, name) values
      ('c0000000-0000-4000-8000-000000000001', 'Sahel Express (fictif)'),
      ('c0000000-0000-4000-8000-000000000002', 'Faso Voyages (fictif)');
    insert into public.stations (id, company_id, city, name, lat, lng) values
      ('a0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Ouagadougou', 'Gare centrale', 12.3714, -1.5197),
      ('a0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000002', 'Ouagadougou', 'Gare de l''Est', 12.3800, -1.4900),
      ('a0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'Bobo-Dioulasso', 'Gare de Bobo', 11.1771, -4.2979);
    insert into public.schedules (station_id, destination, departure_time, price)
      select s.id::uuid, s.dest, t::time, s.price from (values
        ('a0000000-0000-4000-8000-000000000001', 'Bobo-Dioulasso', 8000),
        ('a0000000-0000-4000-8000-000000000001', 'Koudougou', 2500),
        ('a0000000-0000-4000-8000-000000000002', 'Bobo-Dioulasso', 7500),
        ('a0000000-0000-4000-8000-000000000002', 'Fada N''Gourma', 5000),
        ('a0000000-0000-4000-8000-000000000003', 'Ouagadougou', 8000)) s(id, dest, price),
        unnest(array['07:00', '10:00', '14:00', '18:00', '22:30']) t;
    insert into auth.users (id, email, password) values
      ('d0000000-0000-4000-8000-000000000001', '22670112233@agent.kodaticket.invalid', '${DEMO_PASSWORD}'),
      ('d0000000-0000-4000-8000-000000000002', 'superviseur@demo.test', '${DEMO_PASSWORD}'),
      ('d0000000-0000-4000-8000-000000000003', 'admin@demo.test', '${DEMO_PASSWORD}'),
      ('d0000000-0000-4000-8000-000000000004', 'compagnie@demo.test', '${DEMO_PASSWORD}'),
      ('d0000000-0000-4000-8000-000000000005', 'gare@demo.test', '${DEMO_PASSWORD}');
    insert into public.profiles (id, full_name, role, station_id) values
      ('d0000000-0000-4000-8000-000000000001', 'Agent Démo', 'agent', 'a0000000-0000-4000-8000-000000000001'),
      ('d0000000-0000-4000-8000-000000000002', 'Superviseur Démo', 'supervisor', null),
      ('d0000000-0000-4000-8000-000000000003', 'Admin Démo', 'admin', null);
    insert into public.profiles (id, full_name, role, station_id, company_id) values
      ('d0000000-0000-4000-8000-000000000004', 'Direction Sahel Express', 'company', null, 'c0000000-0000-4000-8000-000000000001'),
      ('d0000000-0000-4000-8000-000000000005', 'Chef de gare Ouaga', 'station', 'a0000000-0000-4000-8000-000000000001', null);
    update public.profiles set phone = '70112233' where id = 'd0000000-0000-4000-8000-000000000001';
  `);
}
