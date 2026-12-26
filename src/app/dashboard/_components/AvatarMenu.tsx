"use client";

import { useEffect, useRef, useState } from "react";
import { LogoutButton } from "@/app/dashboard/_components/LogoutButton";

export function AvatarMenu({
  displayName,
  roleLabel,
}: {
  displayName: string;
  roleLabel: string;
}): React.ReactElement {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent): void {
      if (e.key === "Escape") setOpen(false);
    }
    function onDown(e: MouseEvent): void {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  const initial = (displayName.trim().charAt(0) || "?").toUpperCase();

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        onClick={() => setOpen((v) => !v)}
        className="grid h-8 w-8 place-items-center rounded-full border border-sentinel-border bg-sentinel-panel text-[13px] font-semibold text-sentinel-fg transition hover:border-sentinel-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent"
      >
        {initial}
      </button>
      {open && (
        <div role="menu" className="surface shadow-raised absolute right-0 top-full mt-2 w-56 p-2">
          <div className="px-2 pb-2 pt-1">
            <p className="truncate text-[13px] font-medium text-sentinel-fg">{displayName}</p>
            <p className="truncate text-[12px] text-sentinel-muted">{roleLabel}</p>
          </div>
          <div className="border-t border-sentinel-border pt-2">
            <LogoutButton />
          </div>
        </div>
      )}
    </div>
  );
}
