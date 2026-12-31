import { useEffect, useState } from "react";

export type Owner = { id: number; name: string };

// Usuarios asignables como responsables; vacío si quien mira no es admin
export function useOwners() {
  const [owners, setOwners] = useState<Owner[]>([]);
  useEffect(() => {
    void fetch("/api/admin/users").then(async (r) => { if (r.ok) setOwners((await r.json()) as Owner[]); });
  }, []);
  return owners;
}
