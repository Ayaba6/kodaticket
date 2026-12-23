"use client";
import { useCallback, useEffect, useState } from "react";
import { call } from "./supabase";
import { message } from "./format";

/** Données rafraîchies régulièrement, et une fonction pour lancer une action puis recharger. */
export function useLive<T>(name: string, every = 8000) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => setData(await call<T>(name)), [name]);
  useEffect(() => {
    const tick = () => load().catch((e) => setError(message(e)));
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
  return { data, error, busy, act };
}
