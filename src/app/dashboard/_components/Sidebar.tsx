import Link from "next/link";
import { Icon } from "@/app/dashboard/_components/Icon";
import { NavLink } from "@/app/dashboard/_components/NavLink";
import type { NavGroup } from "@/app/dashboard/_nav";

/**
 * The navy rail on the left of every console page. Full width with labels on
 * large screens, an icon rail on tablets, hidden on phones (see MobileNav).
 */
export function Sidebar({
  groups,
  displayName,
  roleLabel,
}: {
  groups: NavGroup[];
  displayName: string;
  roleLabel: string;
}): React.ReactElement {
  const initial = displayName.slice(0, 1).toUpperCase();
  return (
    <aside
      className="band sticky top-0 hidden h-screen w-16 shrink-0 flex-col md:flex lg:w-60"
      aria-label="Console navigation"
    >
      <Link
        href="/dashboard"
        className="flex h-14 shrink-0 items-center gap-2.5 px-4 lg:px-5"
        aria-label="Sentinel overview"
      >
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-sentinel-accent text-white shadow-[0_0_0_4px_rgba(79,70,229,0.18)]">
          <Icon name="shield" className="h-4 w-4" strokeWidth={2.2} />
        </span>
        <span className="hidden text-[15px] font-semibold tracking-tight lg:block">Sentinel</span>
      </Link>

      <nav className="flex-1 overflow-y-auto px-2 pb-4 pt-1 scrollbar-none lg:px-3">
        {groups.map((g) => (
          <div key={g.title} className="mb-3">
            <p className="mb-1 hidden px-3 text-[11px] font-medium text-sentinel-onBand/45 lg:block">
              {g.title}
            </p>
            <ul className="space-y-px">
              {g.items.map((it) => (
                <li key={it.href}>
                  <NavLink href={it.href} label={it.label} icon={it.icon} variant="sidebar" />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-sentinel-onBand/10 p-3" title={displayName}>
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-sentinel-onBand/15 font-mono text-sm font-semibold text-sentinel-onBand">
            {initial}
          </span>
          <span className="hidden min-w-0 leading-tight lg:block">
            <span className="block truncate text-[13px] font-medium text-sentinel-onBand">
              {displayName}
            </span>
            <span className="block text-[11px] text-sentinel-onBand/60">{roleLabel}</span>
          </span>
        </div>
      </div>
    </aside>
  );
}
