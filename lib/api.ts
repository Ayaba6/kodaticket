import { supabase } from "./supabase";

/** Appelle une route serveur au nom de la personne connectée. */
export async function api(path: string, method: "POST" | "PUT", body: unknown) {
  const { data } = await supabase.auth.getSession();
  const res = await fetch(path, {
    method, headers: { "content-type": "application/json", authorization: `Bearer ${data.session?.access_token}` },
    body: JSON.stringify(body),
  }).catch(() => { throw new Error("Connexion impossible. Vérifiez votre réseau et réessayez."); });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Une erreur est survenue");
}
