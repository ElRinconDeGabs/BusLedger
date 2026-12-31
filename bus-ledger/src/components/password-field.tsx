"use client";

import { useId, useState } from "react";
import Icon from "@/components/icon";
import { ui } from "@/lib/ui";

type Props = { label: string; value: string; onChange: (v: string) => void; autoComplete: string };

export default function PasswordField({ label, value, onChange, autoComplete }: Props) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-bold">{label}</label>
      <div className="relative">
        <input id={id} type={visible ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required spellCheck={false} autoCapitalize="none" className={`${ui.input} pr-12`} />
        <button type="button" onClick={() => setVisible((v) => !v)} aria-pressed={visible} aria-label={`Mostrar ${label.toLowerCase()}`} className="absolute right-0 top-0 grid h-11 w-11 place-items-center rounded-lg text-muted">
          <Icon name={visible ? "eyeOff" : "eye"} />
        </button>
      </div>
    </div>
  );
}
