"use client";
import { useEffect, useState } from "react";

type InstallEvent = Event & { prompt: () => Promise<unknown> };
const KEY = "kodaticket.install";

/** Enregistre le mode hors connexion et propose l'installation. */
export default function Install() {
  const [event, setEvent] = useState<InstallEvent>();
  const [ios, setIos] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV === "production") navigator.serviceWorker?.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
    else {
      // En développement, une ancienne copie hors connexion servirait du code périmé.
      navigator.serviceWorker?.getRegistrations().then((list) => list.forEach((r) => r.unregister())).catch(() => {});
      if ("caches" in window) caches.keys().then((keys) => keys.filter((k) => k.startsWith("kodaticket-")).forEach((k) => caches.delete(k))).catch(() => {});
    }
    let hidden = false;
    try { hidden = localStorage.getItem(KEY) === "non"; } catch { /* stockage refusé */ }
    if (hidden || matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone) return;
    setIos(/iPhone|iPad/.test(navigator.userAgent));
    const ask = (e: Event) => { e.preventDefault(); setEvent(e as InstallEvent); };
    const done = () => setEvent(undefined);
    window.addEventListener("beforeinstallprompt", ask);
    window.addEventListener("appinstalled", done);
    return () => { window.removeEventListener("beforeinstallprompt", ask); window.removeEventListener("appinstalled", done); };
  }, []);

  if (!event && !ios) return null;
  const close = () => { setEvent(undefined); setIos(false); try { localStorage.setItem(KEY, "non"); } catch { /* stockage refusé */ } };
  return (
    <aside className="install" aria-label="Installer l'application">
      <img src="/icon.svg" alt="" width={48} height={48} />
      <p><strong>Installez Kodaticket</strong><br />{ios ? "Touchez Partager, puis « Sur l’écran d’accueil »." : "Vos tickets à portée de main, même sans réseau."}</p>
      {event && <button onClick={async () => { await event.prompt(); setEvent(undefined); }}>Installer</button>}
      <button className="alt" onClick={close}>Plus tard</button>
    </aside>
  );
}
