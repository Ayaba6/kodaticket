export const francs = (n: number) => `${n.toLocaleString("fr-FR").replace(/\u202f/g, "\u00a0")}\u00a0F`;
// Le Burkina Faso est à l'heure UTC toute l'année.
export const isoDay = (offset = 0) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
export const day = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
export const clock = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
export const message = (e: unknown) => (e instanceof Error ? e.message : "Une erreur est survenue");
