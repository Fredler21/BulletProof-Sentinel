"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/app/dashboard/_components/Icon";

export function NavLink({
  href,
  label,
  icon,
  compact = false,
}: {
  href: string;
  label: string;
  icon: IconName;
  compact?: boolean;
}): React.ReactElement {
  const pathname = usePathname();
  // Overview matches exactly; every other item matches its subtree.
  const active =
    href === "/dashboard"
      ? pathname === "/dashboard"
      : pathname === href || pathname.startsWith(`${href}/`);

  if (compact) {
    return (
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={
          "flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[12px] font-medium transition-colors " +
          (active
            ? "bg-sentinel-panelHover text-sentinel-fg"
            : "text-sentinel-muted hover:bg-sentinel-panelHover hover:text-sentinel-fg")
        }
      >
        <Icon name={icon} className={"h-3.5 w-3.5 " + (active ? "text-sentinel-accent" : "")} />
        {label}
      </Link>
    );
  }

  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={
        "group flex items-center gap-3 rounded-md px-3 py-2 text-[13px] font-medium transition-colors " +
        (active
          ? "bg-sentinel-panelHover text-sentinel-fg"
          : "text-sentinel-muted hover:bg-sentinel-panelHover/60 hover:text-sentinel-fg")
      }
    >
      <Icon
        name={icon}
        className={
          "h-4 w-4 shrink-0 " +
          (active ? "text-sentinel-accent" : "text-sentinel-faint group-hover:text-sentinel-body")
        }
      />
      <span>{label}</span>
    </Link>
  );
}
