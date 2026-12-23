import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque } from "next/font/google";
import Link from "next/link";
import Nav from "./Nav";
import "./globals.css";

const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--display", display: "swap" });
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const title = "Kodaticket, votre ticket de car sans faire la queue";
const description = "Choisissez votre compagnie, votre destination et votre heure. Notre agent achète votre ticket et vous le remet à la gare.";

export const metadata: Metadata = {
  metadataBase: new URL(host ? `https://${host}` : "http://localhost:3000"),
  title, description, applicationName: "Kodaticket",
  icons: { icon: "/icon.svg", apple: "/icons/apple-180.png" },
  appleWebApp: { capable: true, title: "Kodaticket", statusBarStyle: "default" },
  openGraph: { title, description, locale: "fr_BF", type: "website", images: [{ url: "/images/partage.png", width: 1200, height: 630, alt: "Un car traverse la savane sous une étoile jaune" }] },
};
export const viewport: Viewport = { themeColor: "#b3161d", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={display.variable}>
      <body>
        {process.env.PAYMENT_MODE === "simulation" && <p className="demo">Version de test : aucun paiement réel</p>}
        <header className="top">
          <Link href="/" className="brand"><img src="/images/logo.svg" alt="" width={52} height={28} />Kodaticket</Link>
          <Nav />
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
