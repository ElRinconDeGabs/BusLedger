import { useEffect, useState } from "react";
import type { Role } from "@/lib/roles";

export type Me = { id: number; name: string; role: Role; closedThrough: string | null };

export function useMe() {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    void fetch("/api/me").then(async (r) => { if (r.ok) setMe((await r.json()) as Me); });
  }, []);
  return me;
}
