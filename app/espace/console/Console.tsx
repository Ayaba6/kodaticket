"use client";
import { useCallback } from "react";
import { useLive } from "@/lib/useLive";
import Accounts from "./Accounts";
import Companies from "./Companies";
import Days from "./Days";
import Journal from "./Journal";
import Orders from "./Orders";
import Overview from "./Overview";
import Schedules from "./Schedules";
import Shell, { usePlace, type Account } from "./Shell";
import type { Catalog, Follow } from "./ui";

const ALL = [
  { key: "accueil", label: "Vue d’ensemble", icon: "grid", admin: true }, { key: "commandes", label: "Commandes", icon: "ticket", admin: false },
  { key: "agents", label: "Agents", icon: "shield", admin: false }, { key: "compagnies", label: "Compagnies et gares", icon: "building", admin: true },
  { key: "horaires", label: "Horaires et prix", icon: "clock", admin: true }, { key: "comptes", label: "Comptes", icon: "users", admin: true },
  { key: "journal", label: "Journal", icon: "list", admin: true },
] as const;
type Section = (typeof ALL)[number]["key"];
export type Go = (s: Section, filter?: string) => void;

/** Console du super administrateur et, en version réduite, du superviseur. */
export default function Console(account: Account) {
  const admin = account.profile.role === "admin";
  const sections = ALL.filter((s) => admin || !s.admin);
  const place = usePlace(sections.map((s) => s.key));
  const follow = useLive<Follow>("supervisor_dashboard");
  const go = useCallback<Go>((section, filter) => { location.hash = filter ? `${section}/${filter}` : section; }, []);
  const count: Partial<Record<Section, number>> = {
    commandes: follow.data?.orders.filter((o) => o.status === "refund_due" || o.late || (o.status === "confirmed" && o.locked)).length,
    agents: follow.data?.days.filter((d) => d.status === "pending").length,
  };
  return (
    <Shell account={account} role={admin ? "Super admin" : "Superviseur"} sections={sections.map((s) => ({ ...s, count: count[s.key] }))} current={place.section} offline={!!follow.error && !follow.data}>
      {admin ? <AdminSections place={place} follow={follow} go={go} me={account.profile.id} />
        : place.section === "agents" ? <Days live={follow} /> : <Orders live={follow} admin={false} filter={place.filter} />}
    </Shell>
  );
}

function AdminSections({ place, follow, go, me }: { place: { section: Section; filter: string }; follow: ReturnType<typeof useLive<Follow>>; go: Go; me: string }) {
  const catalog = useLive<Catalog>("admin_catalog", 60000);
  switch (place.section) {
    case "commandes": return <Orders live={follow} admin filter={place.filter} />;
    case "agents": return <Days live={follow} />;
    case "compagnies": return <Companies live={catalog} />;
    case "horaires": return <Schedules live={catalog} />;
    case "comptes": return <Accounts live={catalog} me={me} />;
    case "journal": return <Journal />;
    default: return <Overview follow={follow.data} catalog={catalog.data} error={follow.error || catalog.error} go={go} />;
  }
}
