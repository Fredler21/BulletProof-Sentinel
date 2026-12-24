import type { IconName } from "@/app/dashboard/_components/Icon";

/**
 * Navigation entries for the console tools. The dashboard shell merges these
 * into its groups; keeping them here lets tools ship without editing the
 * shell layout.
 */
export type NavGroup = "Operations" | "Defense" | "Intelligence" | "Admin";

export interface ExtraNavItem {
  group: NavGroup;
  label: string;
  href: string;
  icon: IconName;
  /** Lowest role that should see the entry; omitted means every signed-in user. */
  minRole?: "it-admin" | "super-admin";
}

export const EXTRA_NAV_ITEMS: ReadonlyArray<ExtraNavItem> = [
  { group: "Defense", label: "Tripwires", href: "/dashboard/tripwires", icon: "tripwire" },
  { group: "Intelligence", label: "IP investigator", href: "/dashboard/investigate", icon: "search" },
  { group: "Admin", label: "Integrations", href: "/dashboard/integrations", icon: "plug", minRole: "it-admin" },
];
