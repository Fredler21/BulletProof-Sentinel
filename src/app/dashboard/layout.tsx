import { redirect } from "next/navigation";
import Link from "next/link";
import { getSessionUser } from "@/lib/server/session";
import { ensureRoleForUser, ROLE_LABEL } from "@/lib/server/roles";
import { LogoutButton } from "@/app/dashboard/_components/LogoutButton";
import { NavLink } from "@/app/dashboard/_components/NavLink";
import { Icon, type IconName } from "@/app/dashboard/_components/Icon";
import { ThemeToggle } from "@/app/dashboard/_components/ThemeToggle";
import { getTheme } from "@/lib/server/theme";

const NAV_GROUPS: {
  label: string;
  items: { href: string; label: string; icon: IconName }[];
}[] = [
  {
    label: "Operations",
    items: [
      { href: "/dashboard", label: "Overview", icon: "overview" },
      { href: "/dashboard/live", label: "Live console", icon: "live" },
      { href: "/dashboard/events", label: "Events", icon: "events" },
      { href: "/dashboard/incidents", label: "Incidents", icon: "incidents" },
      { href: "/dashboard/alerts", label: "Alerts", icon: "alerts" },
    ],
  },
  {
    label: "Defense",
    items: [
      { href: "/dashboard/scanner", label: "Scanner", icon: "scanner" },
      { href: "/dashboard/honeypots", label: "Honeypots", icon: "honeypots" },
      { href: "/dashboard/projects", label: "Embed API", icon: "embed" },
      { href: "/dashboard/blocklist", label: "Blocklist", icon: "blocklist" },
    ],
  },
  {
    label: "Intelligence",
    items: [
      { href: "/dashboard/copilot", label: "AI copilot", icon: "copilot" },
      { href: "/dashboard/posture", label: "Posture", icon: "posture" },
      { href: "/dashboard/compliance", label: "Compliance", icon: "compliance" },
      { href: "/dashboard/reports", label: "Reports", icon: "reports" },
    ],
  },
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
  const displayName = user.displayName ?? user.email ?? user.uid;
  const initial = displayName.slice(0, 1).toUpperCase();
  const groups = isSuperAdmin
    ? [
        ...NAV_GROUPS,
        {
          label: "Admin",
          items: [{ href: "/dashboard/roles", label: "User roles", icon: "roles" as IconName }],
        },
      ]
    : NAV_GROUPS;

  return (
    <div className="min-h-screen bg-sentinel-bg text-sentinel-fg">
      <div className="flex min-h-screen">
        {/* Sidebar: 240px, flat, grouped navigation */}
        <aside className="hidden w-60 shrink-0 border-r border-sentinel-border bg-sentinel-panel md:block">
          <div className="sticky top-0 flex h-screen flex-col">
            <Link href="/dashboard" className="flex items-center gap-3 px-5 py-5">
              <span className="grid h-8 w-8 place-items-center rounded-md bg-sentinel-accent text-sentinel-onAccent">
                <Icon name="shield" className="h-4.5 w-4.5" strokeWidth={2} />
              </span>
              <span className="leading-tight">
                <span className="block text-[15px] font-semibold tracking-tight text-sentinel-fg">
                  Sentinel
                </span>
                <span className="block text-[11px] text-sentinel-faint">
                  Security operations
                </span>
              </span>
            </Link>

            <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label="Main">
              {groups.map((g) => (
                <div key={g.label} className="mb-4">
                  <p className="mb-1 px-3 text-[11px] font-medium text-sentinel-dim">
                    {g.label}
                  </p>
                  <div className="space-y-0.5">
                    {g.items.map((it) => (
                      <NavLink key={it.href} href={it.href} label={it.label} icon={it.icon} />
                    ))}
                  </div>
                </div>
              ))}
            </nav>

            <div className="border-t border-sentinel-border p-3">
              <div className="flex items-center gap-3 px-2 py-1">
                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-sentinel-accent/15 font-mono text-xs font-semibold text-sentinel-accent">
                  {initial}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium text-sentinel-fg">{displayName}</p>
                  <p className="text-[11px] text-sentinel-faint">{ROLE_LABEL[role.role]}</p>
                </div>
              </div>
            </div>
          </div>
        </aside>

        {/* Main column */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 border-b border-sentinel-border bg-sentinel-bg/90 backdrop-blur">
            <div className="flex items-center justify-between px-4 py-3 md:px-6">
              <Link href="/dashboard" className="flex items-center gap-2 md:hidden">
                <span className="grid h-7 w-7 place-items-center rounded-md bg-sentinel-accent text-sentinel-onAccent">
                  <Icon name="shield" className="h-4 w-4" strokeWidth={2} />
                </span>
                <span className="text-sm font-semibold text-sentinel-fg">Sentinel</span>
              </Link>
              <div className="hidden items-center gap-2 text-[12px] text-sentinel-muted md:flex">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-pulse-ring rounded-full bg-sev-healthy/60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-sev-healthy" />
                </span>
                Monitoring active
              </div>
              <div className="flex items-center gap-3">
                <div className="hidden text-right sm:block">
                  <p className="text-[12px] font-medium text-sentinel-body">{displayName}</p>
                  <p className="text-[11px] text-sentinel-faint">{ROLE_LABEL[role.role]}</p>
                </div>
                <ThemeToggle initialDark={theme === "dark"} compact />
                <LogoutButton />
              </div>
            </div>
            {/* Mobile navigation */}
            <nav
              className="flex gap-1 overflow-x-auto border-t border-sentinel-border px-3 py-2 md:hidden"
              aria-label="Main"
            >
              {groups.flatMap((g) =>
                g.items.map((it) => (
                  <NavLink key={it.href} href={it.href} label={it.label} icon={it.icon} compact />
                )),
              )}
            </nav>
          </header>

          <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-6 md:px-6 md:py-8">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
