import { redirect } from "next/navigation";
import Link from "next/link";
import { getSessionUser } from "@/lib/server/session";
import { ensureRoleForUser, ROLE_LABEL } from "@/lib/server/roles";
import { LogoutButton } from "@/app/dashboard/_components/LogoutButton";
import { NavLink } from "@/app/dashboard/_components/NavLink";
import { MoreMenu, type NavItem } from "@/app/dashboard/_components/MoreMenu";
import { Icon } from "@/app/dashboard/_components/Icon";
import { ThemeToggle } from "@/app/dashboard/_components/ThemeToggle";
import { getTheme } from "@/lib/server/theme";

/**
 * Console shell. A deep green band carries the brand, the global search, the
 * section tabs and (through `.page-head` on each page) the page title. Cards
 * float over the bottom edge of the band on a grey canvas.
 */
const PRIMARY: NavItem[] = [
  { href: "/dashboard", label: "Overview", icon: "overview" },
  { href: "/dashboard/alerts", label: "Alerts", icon: "alerts" },
  { href: "/dashboard/events", label: "Events", icon: "events" },
  { href: "/dashboard/honeypots", label: "Honeypots", icon: "honeypots" },
  { href: "/dashboard/tripwires", label: "Tripwires", icon: "tripwire" },
  { href: "/dashboard/scanner", label: "Scanner", icon: "scanner" },
  { href: "/dashboard/investigate", label: "Investigate", icon: "investigate" },
  { href: "/dashboard/live", label: "Live console", icon: "live" },
];

const MORE: NavItem[] = [
  { href: "/dashboard/incidents", label: "Incidents", icon: "incidents" },
  { href: "/dashboard/projects", label: "Embed API", icon: "embed" },
  { href: "/dashboard/blocklist", label: "Blocklist", icon: "blocklist" },
  { href: "/dashboard/copilot", label: "AI copilot", icon: "copilot" },
  { href: "/dashboard/posture", label: "Posture", icon: "posture" },
  { href: "/dashboard/compliance", label: "Compliance", icon: "compliance" },
  { href: "/dashboard/reports", label: "Reports", icon: "reports" },
];

const ADMIN: NavItem[] = [
  { href: "/dashboard/integrations", label: "Integrations", icon: "integrations" },
];

const SUPER_ADMIN: NavItem[] = [
  { href: "/dashboard/roles", label: "User roles", icon: "roles" },
];

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}): Promise<React.ReactElement> {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }
  const role = await ensureRoleForUser(user);
  const theme = await getTheme();
  const isSuperAdmin = role.role === "super-admin";
  const isAdmin = isSuperAdmin || role.role === "it-admin";
  const displayName = user.displayName ?? user.email ?? user.uid;
  const initial = displayName.slice(0, 1).toUpperCase();
  const more = [...MORE, ...(isAdmin ? ADMIN : []), ...(isSuperAdmin ? SUPER_ADMIN : [])];

  return (
    <div className="min-h-screen bg-sentinel-bg text-sentinel-fg">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-sentinel-panel focus:px-3 focus:py-2 focus:text-sm focus:text-sentinel-fg focus:shadow-raised"
      >
        Skip to content
      </a>

      <header className="band">
        <div className="mx-auto w-full max-w-console px-4 md:px-6">
          {/* Brand row */}
          <div className="flex h-14 items-center gap-2 sm:gap-3">
            <Link
              href="/dashboard"
              className="flex shrink-0 items-center gap-2.5 rounded-md"
              aria-label="Sentinel overview"
            >
              <span className="grid h-8 w-8 place-items-center rounded-md bg-sentinel-onBand/15 ring-1 ring-sentinel-onBand/30">
                <Icon name="shield" className="h-4 w-4" strokeWidth={2} />
              </span>
              <span className="hidden text-[15px] font-semibold tracking-tight sm:block">
                Sentinel
              </span>
            </Link>

            <form
              action="/dashboard/search"
              role="search"
              className="relative min-w-0 flex-1 md:mx-4 md:max-w-xl"
            >
              <Icon
                name="search"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 opacity-80"
              />
              <input
                name="q"
                type="search"
                placeholder="Search an IP, alert or path"
                aria-label="Search the console"
                autoComplete="off"
                className="input-band"
              />
            </form>

            <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
              <ThemeToggle initialDark={theme === "dark"} compact variant="band" />
              <div className="hidden items-center gap-2 pl-1 md:flex" title={displayName}>
                <span className="grid h-8 w-8 place-items-center rounded-full bg-sentinel-onBand/20 font-mono text-xs font-semibold">
                  {initial}
                </span>
                <span className="leading-tight">
                  <span className="block max-w-[160px] truncate text-[12px] font-medium">
                    {displayName}
                  </span>
                  <span className="block text-[11px] opacity-75">{ROLE_LABEL[role.role]}</span>
                </span>
              </div>
              <LogoutButton variant="band" />
            </div>
          </div>

          {/* Section tabs */}
          <div className="flex items-center gap-1 pb-2 pt-1">
            <nav
              className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto scrollbar-none"
              aria-label="Main"
            >
              {PRIMARY.map((it) => (
                <NavLink key={it.href} href={it.href} label={it.label} icon={it.icon} variant="tab" />
              ))}
            </nav>
            <MoreMenu items={more} />
            <span className="ml-2 hidden shrink-0 items-center gap-2 pl-2 text-[12px] opacity-90 lg:flex">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-pulse-ring rounded-full bg-sentinel-onBand/60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-sentinel-onBand" />
              </span>
              Monitoring active
            </span>
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-console px-4 pb-12 pt-6 md:px-6">
        {children}
      </main>
    </div>
  );
}
