export const MIN_PASSWORD = 10;

/** Renvoie le problème du mot de passe, ou null s'il convient. */
export function passwordProblem(value: unknown): string | null {
  if (typeof value !== "string" || value.length < MIN_PASSWORD) return `Mot de passe : ${MIN_PASSWORD} caractères minimum`;
  if (new TextEncoder().encode(value).length > 72) return "Mot de passe trop long";
  return null;
}
