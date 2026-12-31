import { useCallback, useEffect, useState } from "react";
import { TX_CHANGED } from "@/components/quick-entry";

type State<T> = { url: string | null; data?: T; status?: number };

// Lee una API. Nunca devuelve datos de otra URL y se refresca al registrar un movimiento.
export function useResource<T>(url: string | null) {
  const [state, setState] = useState<State<T>>({ url: null });
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    window.addEventListener(TX_CHANGED, reload);
    return () => window.removeEventListener(TX_CHANGED, reload);
  }, [reload]);

  useEffect(() => {
    if (!url) return;
    let stale = false;
    const load = async () => {
      try {
        const res = await fetch(url);
        const data = res.ok ? ((await res.json()) as T) : undefined;
        if (!stale) setState({ url, data, status: res.status });
      } catch {
        if (!stale) setState({ url, status: 0 });
      }
    };
    void load();
    return () => { stale = true; };
  }, [url, version]);

  const current = state.url === url;
  return {
    data: current ? state.data : undefined,
    failed: current && state.data === undefined,
    loading: url !== null && !current,
    reload,
  };
}
