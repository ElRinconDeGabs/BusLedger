"use client";

import { useMemo, useSyncExternalStore } from "react";
import { DISPLAY_SETTINGS_EVENT, DisplaySettings, getDisplaySettings } from "@/lib/display-settings";

const SERVER = JSON.stringify({ locale: "es-PA", currency: "USD" });

function subscribe(refresh: () => void) {
  window.addEventListener(DISPLAY_SETTINGS_EVENT, refresh);
  window.addEventListener("storage", refresh);
  return () => {
    window.removeEventListener(DISPLAY_SETTINGS_EVENT, refresh);
    window.removeEventListener("storage", refresh);
  };
}

// La instantánea es un texto para que React pueda compararla
export function useDisplaySettings(): DisplaySettings {
  const snapshot = useSyncExternalStore(subscribe, () => JSON.stringify(getDisplaySettings()), () => SERVER);
  return useMemo(() => JSON.parse(snapshot) as DisplaySettings, [snapshot]);
}
