import Link from "next/link";
import { Icon } from "@/app/dashboard/_components/Icon";
import { NavLink } from "@/app/dashboard/_components/NavLink";
import type { NavGroup } from "@/app/dashboard/_nav";

/**
 * The 64px icon rail on the left of every console page from tablet width up.
 * Icons only, with tooltips. Hidden on phones (see MobileNav). The item list
 * scrolls (scrollbar hidden) when a window is too short for it, and tightens
 * its rhythm in windows up to 920px tall so it rarely has to.
 *
 * The rail is sticky, which makes it a stacking context, so its fixed
 * tooltips can only rise as high as the rail itself. z-10 lifts it over the
 * page's positioned content (cards, the map) and keeps it under the command
 * bar (z-20), which holds the command palette and the avatar menu.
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
      className="sticky top-0 z-10 hidden h-screen w-16 shrink-0 flex-col items-center border-r border-sentinel-border bg-sentinel-bg md:flex"
      aria-label="Console navigation"
    >
      <Link
        href="/dashboard"
        prefetch={false}
        className="flex h-14 shrink-0 items-center justify-center short:h-12"
        aria-label="Sentinel overview"
      >
        <span className="grid h-8 w-8 place-items-center rounded-md bg-sentinel-accentMuted text-sentinel-accent">
          <Icon name="shield" className="h-4 w-4" strokeWidth={2.2} />
        </span>
      </Link>

      <nav className="flex min-h-0 w-full flex-1 flex-col items-center overflow-y-auto overscroll-contain pb-4 pt-1 scrollbar-none short:pb-2">
        {groups.map((g, i) => (
          <div key={g.title} className="flex flex-col items-center">
            {i > 0 ? <hr className="my-2 w-8 border-sentinel-border short:my-1.5" /> : null}
            <h2 className="sr-only">{g.title}</h2>
            <ul className="flex flex-col items-center gap-1 short:gap-0.5">
              {g.items.map((it) => (
                <li key={it.href}>
                  <NavLink href={it.href} label={it.label} icon={it.icon} variant="sidebar" />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="flex h-14 shrink-0 items-center justify-center short:h-12">
        <span
          title={displayName + ", " + roleLabel}
          className="grid h-8 w-8 place-items-center rounded-full bg-sentinel-panelHover font-mono text-sm font-semibold text-sentinel-fg"
        >
          {initial}
        </span>
      </div>
    </aside>
  );
}
