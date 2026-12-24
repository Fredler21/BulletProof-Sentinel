"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/app/dashboard/_components/Icon";
import { NavLink, isActivePath, tabClass } from "@/app/dashboard/_components/NavLink";

export type NavItem = { href: string; label: string; icon: IconName };

/**
 * The "More" tab at the end of the section tabs. Holds the less frequently
 * used sections so the primary row stays short enough for a phone.
 */
export function MoreMenu({
  items,
  label = "More",
}: {
  items: NavItem[];
  label?: string;
}): React.ReactElement {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent | TouchEvent): void {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent): void {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const active = items.some((it) => isActivePath(pathname, it.href));
  const current = items.find((it) => isActivePath(pathname, it.href));

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={tabClass(active)}
      >
        {current ? current.label : label}
        <Icon
          name="chevron"
          className={"h-3.5 w-3.5 transition-transform " + (open ? "rotate-180" : "")}
        />
      </button>
      {open && (
        <div
          role="menu"
          className="surface absolute right-0 top-full z-40 mt-1.5 w-60 p-1.5 text-sentinel-fg shadow-raised"
        >
          {items.map((it) => (
            <NavLink key={it.href} href={it.href} label={it.label} icon={it.icon} variant="menu" />
          ))}
        </div>
      )}
    </div>
  );
}
