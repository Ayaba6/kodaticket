const PATHS = {
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16.5 16.5 21 21",
  ticket: "M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4zM14 6v12",
  user: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c.6-4 3.8-6 8-6s7.400 2 8 6",
  phone: "M7 3h10v18H7zM11 18h2",
  bus: "M4 5h16v12H4zM4 11h16M7 17v3M17 17v3M8 14h.01M16 14h.01",
  refund: "M4 9h11a5 5 0 0 1 0 10H8M8 5 4 9l4 4",
  shield: "M12 3l8 3v6c0 5-3.500 7.800-8 9-4.500-1.200-8-4-8-9V6zM8.500 12l2.500 2.500 4.500-5",
  offline: "M3 3l18 18M5 12a10 10 0 0 1 4-2.500M12 8c3 0 5.500 1.500 7.500 3.500M9 16a4.500 4.500 0 0 1 6 0M12 20h.01",
  arrow: "M5 12h14M13 6l6 6-6 6",
};
export function Icon({ name, size = 22 }: { name: keyof typeof PATHS; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}
