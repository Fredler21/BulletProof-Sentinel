import type { IconName } from "@/app/dashboard/_components/Icon";

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

/** Navigation groups for the sidebar. Admin entries are appended per role. */
export const NAV_GROUPS: NavGroup[] = [
  {
    title: "Monitor",
    items: [
      { href: "/dashboard", label: "Overview", icon: "overview" },
      { href: "/dashboard/live", label: "Live console", icon: "live" },
      { href: "/dashboard/alerts", label: "Alerts", icon: "alerts" },
      { href: "/dashboard/events", label: "Events", icon: "events" },
      { href: "/dashboard/incidents", label: "Incidents", icon: "incidents" },
    ],
  },
  {
    title: "Defend",
    items: [
      { href: "/dashboard/honeypots", label: "Honeypots", icon: "honeypots" },
      { href: "/dashboard/tripwires", label: "Tripwires", icon: "tripwire" },
      { href: "/dashboard/blocklist", label: "Blocklist", icon: "blocklist" },
      { href: "/dashboard/projects", label: "Embed API", icon: "embed" },
    ],
  },
  {
    title: "Assess",
    items: [
      { href: "/dashboard/scanner", label: "Scanner", icon: "scanner" },
      { href: "/dashboard/posture", label: "Posture", icon: "posture" },
      { href: "/dashboard/compliance", label: "Compliance", icon: "compliance" },
      { href: "/dashboard/reports", label: "Reports", icon: "reports" },
    ],
  },
  {
    title: "Intelligence",
    items: [
      { href: "/dashboard/investigate", label: "Investigate", icon: "investigate" },
      { href: "/dashboard/copilot", label: "AI copilot", icon: "copilot" },
    ],
  },
];

export const ADMIN_ITEMS: NavItem[] = [
  { href: "/dashboard/integrations", label: "Integrations", icon: "integrations" },
];

export const SUPER_ADMIN_ITEMS: NavItem[] = [
  { href: "/dashboard/roles", label: "User roles", icon: "roles" },
];

/** The four items pinned to the bottom bar on phones; everything else sits behind More. */
export const MOBILE_PRIMARY: NavItem[] = [
  { href: "/dashboard", label: "Overview", icon: "overview" },
  { href: "/dashboard/alerts", label: "Alerts", icon: "alerts" },
  { href: "/dashboard/events", label: "Events", icon: "events" },
  { href: "/dashboard/honeypots", label: "Honeypots", icon: "honeypots" },
];
