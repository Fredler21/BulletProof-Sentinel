"use client";

import { useState } from "react";
import { Icon } from "@/app/dashboard/_components/Icon";
import { THEME_COOKIE } from "@/lib/theme";

/**
 * Night shift switch. Flips the `dark` class on <html> immediately and stores
 * the choice in a cookie so the next request renders the same theme.
 */
export function ThemeToggle({
  initialDark,
  compact = false,
}: {
  initialDark: boolean;
  compact?: boolean;
}): React.ReactElement {
  const [dark, setDark] = useState(initialDark);

  function toggle(): void {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    document.documentElement.style.colorScheme = next ? "dark" : "light";
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${THEME_COOKIE}=${next ? "dark" : "light"}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
    setDark(next);
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Night shift"
      title={dark ? "Switch to day shift" : "Switch to night shift"}
      onClick={toggle}
      className="inline-flex items-center gap-2 rounded-md border border-sentinel-border px-2.5 py-1.5 text-[12px] font-medium text-sentinel-muted transition-colors hover:bg-sentinel-panelHover hover:text-sentinel-fg"
    >
      <Icon name={dark ? "moon" : "sun"} className="h-3.5 w-3.5" />
      {!compact && <span>Night shift</span>}
      <span
        aria-hidden
        className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
          dark ? "bg-sentinel-accent" : "bg-sentinel-borderStrong"
        }`}
      >
        <span
          className={`absolute h-3 w-3 rounded-full bg-white shadow-sm transition-transform ${
            dark ? "translate-x-3.5" : "translate-x-0.5"
          }`}
        />
      </span>
    </button>
  );
}
