import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kodaticket – Votre ticket de car, sans faire la queue",
  description: "Choisissez votre compagnie, votre destination et votre heure, puis payez par mobile money.",
  icons: "/icon.svg",
};
export const viewport: Viewport = { themeColor: "#0d4f3c" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>
        {process.env.PAYMENT_MODE === "simulation" && <p className="demo">Version de test : aucun paiement réel</p>}
        <header className="top">
          <Link href="/" className="brand">Kodaticket</Link>
          <Link href="/espace">Espace équipe</Link>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
