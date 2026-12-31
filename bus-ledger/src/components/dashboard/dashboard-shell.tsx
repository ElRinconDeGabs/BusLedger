"use client";

import { ReactNode, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { BusLedgerLogo } from "@/components/BusLedgerLogo";
import Dialog from "@/components/dialog";
import Icon from "@/components/icon";
import QuickEntry from "@/components/quick-entry";
import Toaster from "@/components/ui/toaster";
import { saveDisplaySettings } from "@/lib/display-settings";
import { canBill, canImport, ROLE_LABEL, type Role } from "@/lib/roles";

export type AppUser = {
  id: number; name: string; email: string; role: Role;
  organizationId: number; organizationName: string; locale: string; currency: string;
};

type Props = { title: string; currentPath: string; kicker?: string; actions?: ReactNode; children: ReactNode };
type Item = { href: string; label: string };

export default function DashboardShell({ title, currentPath, kicker, actions, children }: Props) {
  const router = useRouter();
  const [user, setUser]     = useState<AppUser | null>(null);
  const [menu, setMenu]     = useState<"more" | "profile" | "mobile" | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/me");
      if (!res.ok) { router.push("/login"); return; }
      const data = (await res.json()) as AppUser;
      setUser(data);
      saveDisplaySettings({ locale: data.locale, currency: data.currency });
    })();
  }, [router]);

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  };

  const main: Item[] = [
    { href: "/dashboard", label: "Inicio" },
    { href: "/transacciones", label: "Movimientos" },
    ...(user && canBill(user.role) ? [{ href: "/cobros", label: "Cobros" }] : []),
    { href: "/busitos", label: "Busitos" },
  ];
  const more: Item[] = [
    { href: "/reportes", label: "Reportes" },
    ...(user && canImport(user.role) ? [{ href: "/importar", label: "Importar" }] : []),
    ...(user?.role === "ADMIN" ? [{ href: "/admin", label: "Administración" }] : []),
  ];
  const active = (href: string) => currentPath === href || currentPath.startsWith(`${href}/`);
  const initials = user?.name.split(" ").map((c) => c[0]).slice(0, 2).join("").toUpperCase() ?? "";

  const tab = (on: boolean) => `relative flex h-full items-center gap-1 px-3 text-sm font-bold ${on ? "text-brand after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:bg-mark" : "text-muted hover:text-ink"}`;
  const row = (i: Item) => (
    <Link key={i.href} href={i.href} aria-current={active(i.href) ? "page" : undefined} onClick={() => setMenu(null)}
      className={`flex min-h-11 items-center rounded-lg px-3 text-sm font-bold ${active(i.href) ? "bg-brand-50 text-brand" : "text-ink hover:bg-surface-2"}`}>
      {i.label}
    </Link>
  );
  const dropdown = (content: ReactNode) => (
    <>
      <div className="fixed inset-0 z-20" onClick={() => setMenu(null)} />
      <div className="absolute right-0 top-full z-30 mt-1 w-56 rounded-lg border border-border bg-surface p-1 shadow-lg">{content}</div>
    </>
  );

  return (
    <div className="min-h-[100dvh] bg-bg text-ink">
      <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2">Ir al contenido</a>
      <header className="sticky top-0 z-10 border-b border-border bg-surface" onKeyDown={(e) => { if (e.key === "Escape") setMenu(null); }}>
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 lg:px-6">
          <Link href="/dashboard" aria-label="BusLedger, ir al inicio" className="flex min-h-11 min-w-11 shrink-0 items-center">
            <BusLedgerLogo height={28} className="hidden w-auto min-[380px]:block" aria-hidden="true" />
            <BusLedgerLogo iconOnly height={28} className="min-[380px]:hidden" aria-hidden="true" />
          </Link>
          <nav aria-label="Principal" className="ml-6 hidden h-full items-center lg:flex">
            {main.map((i) => <Link key={i.href} href={i.href} aria-current={active(i.href) ? "page" : undefined} className={tab(active(i.href))}>{i.label}</Link>)}
            <div className="relative h-full">
              <button type="button" aria-expanded={menu === "more"} onClick={() => setMenu(menu === "more" ? null : "more")} className={tab(more.some((i) => active(i.href)))}>Más <Icon name="down" className="h-4 w-4" /></button>
              {menu === "more" && dropdown(more.map(row))}
            </div>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {user && (
              <button type="button" onClick={() => setAdding(true)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-brand px-4 text-sm font-bold text-white hover:bg-brand-600">
                <Icon name="plus" />Registrar
              </button>
            )}
            <div className="relative hidden lg:block">
              <button type="button" aria-label="Tu cuenta" aria-expanded={menu === "profile"} onClick={() => setMenu(menu === "profile" ? null : "profile")} className="flex min-h-11 items-center gap-1 rounded-lg px-1.5 hover:bg-surface-2">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-brand-50 text-xs font-bold text-brand">{initials}</span>
                <Icon name="down" className="h-4 w-4 text-muted" />
              </button>
              {menu === "profile" && user && dropdown(<>
                <p className="truncate px-3 pt-2 text-sm font-bold">{user.name}</p>
                <p className="truncate px-3 pb-2 text-xs text-muted">{ROLE_LABEL[user.role]} · {user.email}</p>
                {row({ href: "/configuracion", label: "Configuración" })}
                <button onClick={() => void logout()} className="flex min-h-11 w-full items-center rounded-lg px-3 text-sm font-bold text-danger hover:bg-danger-50">Cerrar sesión</button>
              </>)}
            </div>
            <button type="button" aria-label="Abrir menú" onClick={() => setMenu("mobile")} className="grid h-11 w-11 place-items-center rounded-lg hover:bg-surface-2 lg:hidden"><Icon name="menu" className="h-6 w-6" /></button>
          </div>
        </div>
      </header>

      <main id="contenido" className="mx-auto max-w-7xl px-4 pb-10 pt-5 lg:px-6 lg:pt-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm text-muted">{kicker ?? user?.organizationName ?? " "}</p>
            <h1 className="text-[26px] font-bold leading-tight lg:text-[32px]">{title}</h1>
          </div>
          {actions}
        </div>
        <div className="space-y-4">{children}</div>
      </main>

      {menu === "mobile" && user && (
        <Dialog side title="Menú" subtitle={`${user.organizationName} · ${user.name} (${ROLE_LABEL[user.role]})`} onClose={() => setMenu(null)}>
          <nav aria-label="Secciones" className="space-y-1">
            {[...main, ...more, { href: "/configuracion", label: "Configuración" }].map(row)}
            <button onClick={() => void logout()} className="flex min-h-11 w-full items-center rounded-lg px-3 text-sm font-bold text-danger">Cerrar sesión</button>
          </nav>
        </Dialog>
      )}
      {adding && user && <QuickEntry role={user.role} onClose={() => setAdding(false)} />}
      <Toaster />
    </div>
  );
}
