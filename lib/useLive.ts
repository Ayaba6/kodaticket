"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { call } from "./supabase";
import { message } from "./format";

/** Données rafraîchies régulièrement, et une fonction pour lancer une action puis recharger. */
export function useLive<T>(name: string, every = 8000, args?: Record<string, unknown>) {
  const key = JSON.stringify(args ?? {});
  const [data, setData] = useState<T>();
  const [error, setError] = useState(""); // échec d'une action
  const [offline, setOffline] = useState(""); // échec du rafraîchissement
  const [busy, setBusy] = useState(false);

  const turn = useRef(0);
  const load = useCallback(async () => {
    const mine = ++turn.current;
    const next = await call<T>(name, JSON.parse(key));
    if (mine === turn.current) { setData(next); setOffline(""); } // une réponse dépassée n'écrase pas la dernière
  }, [name, key]);
  useEffect(() => {
    const tick = () => load().catch((e) => setOffline(message(e)));
    tick();
    const t = setInterval(tick, every);
    return () => clearInterval(t);
  }, [load, every]);

  const act = async (action: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true); setError("");
    try { await action(); await load(); return true; }
    catch (e) { setError(message(e)); return false; }
    finally { setBusy(false); }
  };
  return { data, error: error || offline, busy, act, clear: () => setError("") };
}
