import type { Viewport } from "next";

export const viewport: Viewport = { themeColor: "#ffffff" };

/** L'espace pro garde un fond clair, plus reposant pour une journée de travail. */
export default function ProLayout({ children }: { children: React.ReactNode }) {
  return <div className="pro">{children}</div>;
}
