"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/app/dashboard/_components/Icon";
import { isActivePath } from "@/app/dashboard/_components/NavLink";
import type { NavGroup, NavItem } from "@/app/dashboard/_nav";

/**
 * Bottom tab bar for phones. Four pinned destinations plus a More sheet that
 * lists every section. Hidden from md upwards, where the sidebar takes over.
 */
export function MobileNav({
  primary,
  groups,
}: {
  primary: NavItem[];
  groups: NavGroup[];
}): React.ReactElement {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  const pinned = new Set(primary.map((p) => p.href));
  const moreActive = !primary.some((p) => isActivePath(pathname, p.href));

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-40 bg-sentinel-band/60 backdrop-blur-[2px] md:hidden"
          onClick={() => setOpen(false)}
          aria-hidden="true"
        />
      )}
      <div
        id="mobile-more"
        role="dialog"
        aria-modal="true"
        aria-label="All sections"
        className={
          "fixed inset-x-0 bottom-0 z-50 max-h-[80vh] overflow-y-auto rounded-t-2xl border-t border-sentinel-border bg-sentinel-panel p-4 pb-6 shadow-raised transition-all duration-300 ease-out md:hidden " +
          (open ? "visible translate-y-0" : "invisible pointer-events-none translate-y-full")
        }
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-sentinel-dim" />
        {groups.map((g) => (
          <div key={g.title} className="mb-3">
            <p className="mb-1 px-1 text-[11px] font-medium text-sentinel-faint">{g.title}</p>
            <ul className="grid grid-cols-2 gap-1">
              {g.items
                .filter((it) => !pinned.has(it.href))
                .map((it) => {
                  const active = isActivePath(pathname, it.href);
                  return (
                    <li key={it.href}>
                      <Link
                        href={it.href}
                        aria-current={active ? "page" : undefined}
                        className={
                          "flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-[13px] font-medium " +
                          (active
                            ? "bg-sentinel-accentMuted text-sentinel-accent"
                            : "text-sentinel-body hover:bg-sentinel-panelHover")
                        }
                      >
                        <Icon name={it.icon} className="h-4 w-4 shrink-0" />
                        {it.label}
                      </Link>
                    </li>
                  );
                })}
            </ul>
          </div>
        ))}
      </div>

      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-sentinel-border bg-sentinel-panel/95 backdrop-blur md:hidden"
        aria-label="Primary"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <ul className="grid h-14 grid-cols-5">
          {primary.map((it) => {
            const active = isActivePath(pathname, it.href);
            return (
              <li key={it.href}>
                <Link
                  href={it.href}
                  aria-current={active ? "page" : undefined}
                  className={
                    "flex h-full flex-col items-center justify-center gap-1 text-[10px] font-medium " +
                    (active ? "text-sentinel-accent" : "text-sentinel-muted")
                  }
                >
                  <Icon name={it.icon} className="h-5 w-5" strokeWidth={active ? 2.2 : 1.8} />
                  {it.label}
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-controls="mobile-more"
              className={
                "flex h-full w-full flex-col items-center justify-center gap-1 text-[10px] font-medium " +
                (moreActive || open ? "text-sentinel-accent" : "text-sentinel-muted")
              }
            >
              <Icon name={open ? "close" : "menu"} className="h-5 w-5" strokeWidth={1.8} />
              More
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}
