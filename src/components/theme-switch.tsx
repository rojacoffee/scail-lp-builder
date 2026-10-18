"use client";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const options = [
  { value: "light", label: "Terang", Icon: Sun },
  { value: "dark", label: "Gelap", Icon: Moon },
  { value: "system", label: "Sistem", Icon: Monitor },
];

export function ThemeSwitch() {
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  return (
    <div className="theme-switch" role="group" aria-label="Tema tampilan">
      {options.map(({ value, label, Icon }) => (
        <button key={value} type="button" aria-label={`Tema ${label.toLowerCase()}`} title={label}
          aria-pressed={mounted && theme === value} onClick={() => setTheme(value)}>
          <Icon size={16} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
