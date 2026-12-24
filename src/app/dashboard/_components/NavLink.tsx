"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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

  // Sidebar: lives on the navy rail. Labels hide on the tablet icon rail.
  return (
    <Link
      href={href}
      title={label}
      aria-current={active ? "page" : undefined}
      className={
        "group flex items-center justify-center gap-3 rounded-lg px-2 py-[7px] text-[13px] font-medium transition-colors lg:justify-start lg:px-3 " +
        (active
          ? "bg-sentinel-accent text-white shadow-[0_6px_16px_-8px_rgba(79,70,229,0.9)]"
          : "text-sentinel-onBand/75 hover:bg-sentinel-onBand/10 hover:text-sentinel-onBand")
      }
    >
      <Icon
        name={icon}
        className={"h-[18px] w-[18px] shrink-0 " + (active ? "text-white" : "text-sentinel-onBand/60 group-hover:text-sentinel-onBand")}
        strokeWidth={active ? 2.1 : 1.8}
      />
      <span className="hidden lg:inline">{label}</span>
    </Link>
  );
}
