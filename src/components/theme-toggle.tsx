"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  applyTheme,
  readThemeChoice,
  saveThemeChoice,
  THEME_EVENT,
  type ThemeChoice,
} from "@/lib/theme";

const CHOICES: Array<{ id: ThemeChoice; label: string }> = [
  { id: "system", label: "Auto" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

function subscribe(listener: () => void) {
  window.addEventListener(THEME_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(THEME_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

function choiceSnapshot(): ThemeChoice {
  return readThemeChoice();
}

function choiceServer(): ThemeChoice {
  return "system";
}

export function ThemeToggle() {
  const choice = useSyncExternalStore(subscribe, choiceSnapshot, choiceServer);

  useEffect(() => {
    applyTheme(readThemeChoice());
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystem = () => {
      if (readThemeChoice() === "system") applyTheme("system");
    };
    media.addEventListener("change", onSystem);
    return () => media.removeEventListener("change", onSystem);
  }, []);

  return (
    <div className="theme-toggle" role="group" aria-label="Color theme">
      {CHOICES.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={choice === item.id}
          onClick={() => saveThemeChoice(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
