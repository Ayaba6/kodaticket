import { createClient } from "@supabase/supabase-js";

/** Client à pleins droits : à n'importer que dans app/api. */
export function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (typeof window !== "undefined" || !url || !key) throw new Error("Supabase non configuré côté serveur");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
