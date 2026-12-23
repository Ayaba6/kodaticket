import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "http://supabase-non-configure.invalid";
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "non-configure";

export const supabase = createClient(url, key);

/** Appelle une fonction de la base et transforme l'échec en message lisible. */
export async function call<T = unknown>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) {
    if (error.code === "PGRST202") throw new Error("La base n’est pas à jour : exécutez dans Supabase le dernier fichier du dossier supabase/migrations.");
    const network = /fetch|network/i.test(error.message);
    throw new Error(network ? "Connexion impossible. Vérifiez votre réseau et réessayez." : error.message);
  }
  return data as T;
}
