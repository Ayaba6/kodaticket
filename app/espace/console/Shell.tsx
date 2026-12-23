"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/app/icons";
import Sheet from "@/app/Sheet";
import type { Profile } from "../page";
import Password from "../Password";
import { initials, Ui } from "./ui";
import "./console.css";

type IconName = Parameters<typeof Icon>[0]["name"];
export type Account = { profile: Profile; reload: () => Promise<void>; signOut: () => void };

/** La section ouverte vit dans l'adresse : le bouton retour et le rechargement fonctionnent. */
export function usePlace<K extends string>(keys: readonly K[]): { section: K; filter: string } {
  const [hash, setHash] = useState("");
  useEffect(() => {
    const read = () => { setHash(location.hash.slice(1)); scrollTo(0, 0); };
    read();
    addEventListener("hashchange", read);
    return () => removeEventListener("hashchange", read);
  }, []);
  const [section, filter = ""] = hash.split("/");
  return { section: keys.find((k) => k === section) ?? keys[0], filter };
}

/** Cadre commun aux espaces de travail : menu, compte, confirmations et messages. */
export default function Shell({ account: { profile, reload, signOut }, role, sections, current, offline, bottom, children }: {
  account: Account; role: string; sections: { key: string; label: string; icon: IconName; count?: number }[]; current: string; offline: boolean; bottom?: boolean; children: React.ReactNode;
}) {
  const [toast, setToast] = useState("");
  const [question, setQuestion] = useState<Parameters<React.ContextType<typeof Ui>["confirm"]>[0]>();
  const [changing, setChanging] = useState(false);
  const menu = useRef<HTMLElement>(null);
  const notify = useCallback((text: string) => setToast(text), []);
  const confirm = useCallback((q: NonNullable<typeof question>) => setQuestion(q), []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 4000); return () => clearTimeout(t); }, [toast]);
  // Sur téléphone, la section ouverte reste visible dans la barre.
  useEffect(() => { const m = menu.current, a = m?.querySelector<HTMLElement>("[aria-current]"); if (m && a) m.scrollLeft = a.offsetLeft - (m.clientWidth - a.offsetWidth) / 2; }, [current]);

  return (
    <Ui.Provider value={{ notify, confirm }}>
      <div className={`console ${bottom ? "thumb" : ""}`}>
        <aside className="side">
          <Link href="/" className="brand"><img src="/images/logo.svg" alt="" width={29} height={30} />Kodaticket</Link>
          {sections.length > 0 && <nav ref={menu} aria-label="Sections">{sections.map(({ key, label, icon, count }) => (
            <a key={key} href={`#${key}`} aria-current={current === key ? "page" : undefined}><Icon name={icon} size={20} /><span>{label}</span>
              {!!count && <b aria-label={`${count} à traiter`}>{count}</b>}</a>))}</nav>}
          <div className="me">
            <span className="avatar" aria-hidden="true">{initials(profile.name)}</span>
            <p><strong>{profile.name}</strong>{role}</p>
            {!bottom && <><button aria-label="Changer mon mot de passe" title="Changer mon mot de passe" onClick={() => setChanging(true)}><Icon name="key" size={19} /></button>
            <button aria-label="Se déconnecter" title="Se déconnecter" onClick={signOut}><Icon name="out" size={19} /></button></>}
          </div>
        </aside>
        <div className="work">
          <header className="title"><h1>{sections.find((s) => s.key === current)?.label ?? ""}</h1><span className={`live ${offline ? "off" : ""}`}>{offline ? "Hors connexion" : "En direct"}</span></header>
          {children}
        </div>
        {question && <Sheet title={question.title} onClose={() => setQuestion(undefined)}>
          <p>{question.text}</p>
          <div className="choice"><button className="alt" onClick={() => setQuestion(undefined)}>Annuler</button>
            <button className="stop" onClick={() => { question.run(); setQuestion(undefined); }}>{question.label}</button></div>
        </Sheet>}
        {changing && <Sheet title="Mon mot de passe" onClose={() => setChanging(false)}>
          <Password forced={false} onDone={async () => { await reload(); setChanging(false); notify("Mot de passe changé. Vos autres appareils sont déconnectés."); }} />
        </Sheet>}
        <div className="toast" role="status">{toast && <p><Icon name="check" size={20} />{toast}</p>}</div>
      </div>
    </Ui.Provider>
  );
}
