import Link from "next/link";
import { Icon } from "@/app/dashboard/_components/Icon";
import { ThemeToggle } from "@/app/dashboard/_components/ThemeToggle";
import { ThreatPill } from "@/app/dashboard/_components/ThreatPill";
import { AvatarMenu } from "@/app/dashboard/_components/AvatarMenu";
import type { LiveThreat } from "@/lib/liveTypes";

export function CommandBar({
  displayName,
  roleLabel,
  threat,
  openAlerts,
  initialDark,
  searchSlot,
}: {
  displayName: string;
  roleLabel: string;
  threat: LiveThreat | null;
  openAlerts: number;
  initialDark: boolean;
  searchSlot: React.ReactNode;
}): React.ReactElement {
  const bellLabel = openAlerts === 1 ? "1 open alert" : `${openAlerts} open alerts`;
  return (
    <header className="sticky top-0 z-20 h-14 border-b border-sentinel-border bg-sentinel-bg/85 backdrop-blur">
      <div className="flex h-full items-center gap-2 px-4 sm:gap-3 md:px-6">
        <Link
          href="/dashboard"
          className="flex shrink-0 items-center gap-2 md:hidden"
          aria-label="Sentinel overview"
        >
          <span className="grid h-8 w-8 place-items-center rounded-md bg-sentinel-accentMuted text-sentinel-accent">
            <Icon name="shield" className="h-4 w-4" strokeWidth={2.2} />
          </span>
        </Link>
        <span className="hidden font-display text-[15px] font-semibold tracking-tight md:block">
          Bulletproof Sentinel
        </span>

        <div className="min-w-0 flex-1 md:ml-4 md:max-w-xl">{searchSlot}</div>

        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          {threat && (
            <span className="hidden lg:block">
              <ThreatPill threat={threat} />
            </span>
          )}
          <ThemeToggle initialDark={initialDark} compact />
          <Link
            href="/dashboard/alerts"
            aria-label={bellLabel}
            className="relative grid h-9 w-9 place-items-center rounded-lg text-sentinel-muted transition hover:bg-sentinel-panel hover:text-sentinel-fg"
          >
            <Icon name="bell" className="h-[18px] w-[18px]" />
            {openAlerts > 0 && (
              <span className="absolute -right-0.5 -top-0.5 grid min-w-[16px] place-items-center rounded-full bg-sentinel-accent px-1 text-[10px] font-semibold leading-4 text-sentinel-onAccent">
                {openAlerts > 99 ? "99+" : openAlerts}
              </span>
            )}
          </Link>
          <AvatarMenu displayName={displayName} roleLabel={roleLabel} />
        </div>
      </div>
    </header>
  );
}
