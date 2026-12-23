"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./icons";

const LINKS = [["/", "Réserver", "search"], ["/mes-tickets", "Mes tickets", "ticket"], ["/espace", "Espace pro", "user"]] as const;

export default function Nav() {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="Navigation principale">
      {LINKS.map(([href, label, icon]) => {
        const active = href === "/" ? path === "/" : path.startsWith(href) || (href === "/mes-tickets" && path.startsWith("/commande"));
        return <Link key={href} href={href} aria-current={active ? "page" : undefined}><Icon name={icon} />{label}</Link>;
      })}
    </nav>
  );
}
