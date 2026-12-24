import { redirect } from "next/navigation";
import Link from "next/link";
import { getSessionUser } from "@/lib/server/session";
import { ensureRoleForUser, ROLE_LABEL } from "@/lib/server/roles";
import { LogoutButton } from "@/app/dashboard/_components/LogoutButton";
import { Sidebar } from "@/app/dashboard/_components/Sidebar";
import { MobileNav } from "@/app/dashboard/_components/MobileNav";
import { Icon } from "@/app/dashboard/_components/Icon";
import { ThemeToggle } from "@/app/dashboard/_components/ThemeToggle";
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
 * a slim top bar carries search and session controls, and pages render on a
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
        <header className="sticky top-0 z-20 border-b border-sentinel-border bg-sentinel-panel/85 backdrop-blur">
          <div className="flex h-14 items-center gap-2 px-4 sm:gap-3 md:px-6">
            <Link
              href="/dashboard"
              className="flex shrink-0 items-center gap-2 md:hidden"
              aria-label="Sentinel overview"
            >
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-sentinel-accent text-white">
                <Icon name="shield" className="h-4 w-4" strokeWidth={2.2} />
              </span>
            </Link>

            <form
              action="/dashboard/search"
              role="search"
              className="relative min-w-0 flex-1 md:max-w-xl"
            >
              <Icon
                name="search"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-sentinel-faint"
              />
              <input
                name="q"
                type="search"
                placeholder="Search an IP, alert or path"
                aria-label="Search the console"
                autoComplete="off"
                className="input h-9 pl-9"
              />
            </form>

            <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
              <span className="hidden items-center gap-2 pr-2 text-[12px] text-sentinel-muted lg:flex">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-pulse-ring rounded-full bg-sev-low/60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-sev-low" />
                </span>
                Monitoring
              </span>
              <ThemeToggle initialDark={theme === "dark"} compact />
              <LogoutButton />
            </div>
          </div>
        </header>

        <main id="main" className="mx-auto w-full max-w-console px-4 pb-24 pt-6 md:px-6 md:pb-12">
          {children}
        </main>
      </div>

      <MobileNav primary={MOBILE_PRIMARY} groups={groups} />
    </div>
  );
}
