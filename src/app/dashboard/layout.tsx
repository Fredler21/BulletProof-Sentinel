import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/server/session";
import { ensureRoleForUser, ROLE_LABEL } from "@/lib/server/roles";
import { Sidebar } from "@/app/dashboard/_components/Sidebar";
import { MobileNav } from "@/app/dashboard/_components/MobileNav";
import { Icon } from "@/app/dashboard/_components/Icon";
import { CommandBar } from "@/app/dashboard/_components/CommandBar";
import { getThreatSnapshot } from "@/lib/server/liveSnapshot";
import { listRecentAlerts } from "@/lib/server/events";
import { getTheme } from "@/lib/server/theme";
import {
  ADMIN_ITEMS,
  MOBILE_PRIMARY,
  NAV_GROUPS,
  SUPER_ADMIN_ITEMS,
  type NavGroup,
} from "@/app/dashboard/_nav";

/**
 * Console shell. A navy sidebar carries the brand and the grouped navigation,
 * a command bar carries search, threat level and session controls, and pages render on a
 * cool grey canvas. Phones get a bottom tab bar instead of the sidebar.
 */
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
  const [threat, alerts] = await Promise.all([
    getThreatSnapshot().catch(() => null),
    listRecentAlerts(100).catch(() => []),
  ]);
  const openAlerts = alerts.filter((a) => (a.status ?? "open") !== "resolved").length;
  const isSuperAdmin = role.role === "super-admin";
  const isAdmin = isSuperAdmin || role.role === "it-admin";
  const displayName = user.displayName ?? user.email ?? user.uid;

  const adminItems = [...(isAdmin ? ADMIN_ITEMS : []), ...(isSuperAdmin ? SUPER_ADMIN_ITEMS : [])];
  const groups: NavGroup[] =
    adminItems.length > 0 ? [...NAV_GROUPS, { title: "Admin", items: adminItems }] : NAV_GROUPS;

  return (
    <div className="flex min-h-screen bg-sentinel-bg text-sentinel-fg">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-sentinel-panel focus:px-3 focus:py-2 focus:text-sm focus:text-sentinel-fg focus:shadow-raised"
      >
        Skip to content
      </a>

      <Sidebar groups={groups} displayName={displayName} roleLabel={ROLE_LABEL[role.role]} />

      <div className="flex min-w-0 flex-1 flex-col">
        <CommandBar
          displayName={displayName}
          roleLabel={ROLE_LABEL[role.role]}
          threat={threat}
          openAlerts={openAlerts}
          initialDark={theme === "dark"}
          searchSlot={
            <form action="/dashboard/search" role="search" className="relative">
              <Icon
                name="search"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sentinel-faint"
              />
              <input
                name="q"
                type="search"
                placeholder="Search, jump or ask..."
                aria-label="Search the console"
                autoComplete="off"
                className="input h-9 pl-9 pr-16"
              />
              <kbd className="kbd pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 sm:inline-flex">
                Ctrl K
              </kbd>
            </form>
          }
        />

        <main id="main" className="mx-auto w-full max-w-console px-4 pb-24 pt-6 md:px-6 md:pb-12">
          {children}
        </main>
      </div>

      <MobileNav primary={MOBILE_PRIMARY} groups={groups} />
    </div>
  );
}
