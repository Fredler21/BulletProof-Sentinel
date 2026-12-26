"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon, type IconName } from "@/app/dashboard/_components/Icon";

type Variant = "sidebar" | "tab" | "menu";

export function isActivePath(pathname: string, href: string): boolean {
  // Overview matches exactly; every other item matches its subtree.
  return href === "/dashboard"
    ? pathname === "/dashboard"
    : pathname === href || pathname.startsWith(`${href}/`);
}

export function tabClass(active: boolean): string {
  return (
    "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors " +
    (active
      ? "bg-sentinel-accentMuted text-sentinel-accent"
      : "text-sentinel-muted hover:bg-sentinel-panelHover hover:text-sentinel-fg")
  );
}

export function NavLink({
  href,
  label,
  icon,
  compact = false,
  variant,
}: {
  href: string;
  label: string;
  icon: IconName;
  /** Legacy alias for variant="tab". */
  compact?: boolean;
  variant?: Variant;
}): React.ReactElement {
  const pathname = usePathname();
  const active = isActivePath(pathname, href);
  const mode: Variant = variant ?? (compact ? "tab" : "sidebar");
  // Where the rail tooltip sits, in viewport pixels; null while hidden. The
  // tooltip is fixed so the scrolling rail cannot clip it, which means it has
  // to hide when anything scrolls under it.
  const [tip, setTip] = useState<{ top: number; left: number } | null>(null);
  useEffect(() => {
    if (!tip) return;
    const hide = (): void => setTip(null);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [tip]);

  if (mode === "tab") {
    return (
      <Link href={href} aria-current={active ? "page" : undefined} className={tabClass(active)}>
        <Icon name={icon} className="h-3.5 w-3.5" />
        {label}
      </Link>
    );
  }

  if (mode === "menu") {
    return (
      <Link
        href={href}
        role="menuitem"
        aria-current={active ? "page" : undefined}
        className={
          "flex items-center gap-3 rounded-md px-3 py-2 text-[13px] font-medium transition-colors " +
          (active
            ? "bg-sentinel-accentMuted text-sentinel-accent"
            : "text-sentinel-body hover:bg-sentinel-panelHover hover:text-sentinel-fg")
        }
      >
        <Icon
          name={icon}
          className={"h-4 w-4 shrink-0 " + (active ? "text-sentinel-accent" : "text-sentinel-faint")}
        />
        <span>{label}</span>
      </Link>
    );
  }

  // Sidebar: the 64px icon rail. Icon only, label in a tooltip and for screen readers.
  // No prefetch: the rail is on every page, and prefetching all of it from
  // every page view would count toward the operator's own flood limit.
  const showTip = (el: HTMLElement): void => {
    const r = el.getBoundingClientRect();
    setTip({ top: r.top + r.height / 2, left: r.right + 12 });
  };
  return (
    <Link
      href={href}
      prefetch={false}
      aria-current={active ? "page" : undefined}
      onMouseEnter={(e) => showTip(e.currentTarget)}
      onMouseLeave={() => setTip(null)}
      onFocus={(e) => {
        if (e.currentTarget.matches(":focus-visible")) showTip(e.currentTarget);
      }}
      onBlur={() => setTip(null)}
      className={
        "relative flex h-10 w-10 items-center justify-center rounded-md transition-colors short:h-9 short:w-9 " +
        (active
          ? "text-sentinel-accent bg-sentinel-accentMuted before:absolute before:-left-3 before:top-1/2 before:h-6 before:w-0.5 before:-translate-y-1/2 before:rounded-full before:bg-sentinel-accent"
          : "text-sentinel-muted hover:bg-sentinel-panelHover hover:text-sentinel-fg")
      }
    >
      <Icon name={icon} className="h-[18px] w-[18px] shrink-0" strokeWidth={active ? 2.1 : 1.8} />
      <span className="sr-only">{label}</span>
      {tip ? (
        <span
          aria-hidden="true"
          style={{ top: tip.top, left: tip.left }}
          className="pointer-events-none fixed z-50 -translate-y-1/2 whitespace-nowrap rounded-md border border-sentinel-border bg-sentinel-panel px-2 py-1 text-[12px] text-sentinel-fg shadow-raised"
        >
          {label}
        </span>
      ) : null}
    </Link>
  );
}
