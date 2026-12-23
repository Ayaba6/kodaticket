/** Numéro burkinabè en 8 chiffres, avec ou sans espaces et indicatif 226. Null s'il est invalide. */
export function phoneDigits(value: unknown): string | null {
  const n = typeof value === "string" ? value.replace(/\D/g, "").replace(/^(00)?226(?=\d{8}$)/, "") : "";
  return /^\d{8}$/.test(n) ? n : null;
}
/** Supabase identifie les comptes par e-mail : celui-ci est interne, jamais affiché, et aucun message n'y part. */
export const phoneLogin = (phone: string) => `226${phone}@agent.kodaticket.invalid`;
export const showPhone = (phone: string) => phone.replace(/(\d\d)(?=\d)/g, "$1 ");
