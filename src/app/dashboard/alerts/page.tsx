import Link from "next/link";
import { listRecentAlerts } from "@/lib/server/events";
import { getFlagsForIps } from "@/lib/server/flags";
import { FlagChips } from "@/app/dashboard/_components/FlagChip";
import { Icon } from "@/app/dashboard/_components/Icon";
import { TimeAgo } from "@/app/dashboard/_components/TimeAgo";
import { StatusPill } from "@/app/dashboard/alerts/_components/StatusPill";
import type { AlertItem, AlertStatus, AttackerFlag } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AlertsPage(): Promise<React.ReactElement> {
  const alerts = await listRecentAlerts(100);
  // Chips are extra: a failed flags read leaves them off instead of breaking the page.
  const flags = await getFlagsForIps(alerts.map((x) => x.ip).filter((ip): ip is string => !!ip)).catch(
    () => new Map<string, AttackerFlag[]>(),
  );
  const open = alerts.filter((a) => (a.status ?? "open") !== "resolved");
  const resolved = alerts.filter((a) => (a.status ?? "open") === "resolved");
  return (
    <div className="space-y-6">
      <div className="page-head flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-headline-md">Alerts</h1>
          <p className="mt-1 text-sm">
            High and critical events that need a decision. Open one to assign it, add notes, or
            block the source.
          </p>
        </div>
        <span className="badge badge-muted">
          {open.length} open of {alerts.length}
        </span>
      </div>

      <section className="surface" aria-labelledby="needs-attention">
        <header className="card-head">
          <h2 id="needs-attention" className="card-title">
            Needs attention
          </h2>
          <span className="badge badge-muted">{open.length}</span>
        </header>
        <AlertList
          alerts={open}
          flags={flags}
          emptyTitle="All quiet"
          emptyBody="No open alerts. One appears here the moment a high or critical event is recorded."
        />
      </section>

      {resolved.length > 0 && (
        <section className="surface" aria-labelledby="resolved">
          <header className="card-head">
            <h2 id="resolved" className="card-title">
              Resolved
            </h2>
            <span className="badge badge-muted">{resolved.length}</span>
          </header>
          <AlertList alerts={resolved} flags={flags} emptyTitle="" emptyBody="" />
        </section>
      )}
    </div>
  );
}

function AlertList({
  alerts,
  flags,
  emptyTitle,
  emptyBody,
}: {
  alerts: AlertItem[];
  flags: Map<string, AttackerFlag[]>;
  emptyTitle: string;
  emptyBody: string;
}): React.ReactElement {
  if (alerts.length === 0) {
    return (
      <div className="flex items-center gap-3 px-4 py-5 md:px-5">
        <span className="sev-disc sev-disc-healthy">
          <Icon name="check" className="h-4 w-4" strokeWidth={2.2} />
        </span>
        <div>
          <p className="text-sm font-medium text-sentinel-fg">{emptyTitle}</p>
          <p className="text-xs text-sentinel-muted">{emptyBody}</p>
        </div>
      </div>
    );
  }
  return (
    <ul className="divide-y divide-sentinel-border">
      {alerts.map((a) => {
        const status: AlertStatus = a.status ?? "open";
        return (
          <li key={a.id}>
            <Link
              prefetch={false}
              href={`/dashboard/alerts/${a.id}`}
              className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-sentinel-panelHover/60 md:items-center md:px-5"
            >
              <span className={`sev-disc sev-disc-${a.severity}`} aria-label={`${a.severity} severity`}>
                <Icon name="warning" className="h-4 w-4" strokeWidth={2} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-medium text-sentinel-fg">{a.title}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="truncate font-mono text-[11px] text-sentinel-faint">{a.source}</span>
                  {a.ip && <FlagChips flags={flags.get(a.ip) ?? []} />}
                  {a.assigneeUid && (
                    <span className="badge badge-muted">
                      {a.assigneeName ?? a.assigneeUid.slice(0, 8)}
                    </span>
                  )}
                  {(a.notesCount ?? 0) > 0 && (
                    <span className="badge badge-muted">{a.notesCount} notes</span>
                  )}
                  {a.acknowledged && <span className="badge badge-accent">Acknowledged</span>}
                  <span className="md:hidden">
                    <StatusPill status={status} />
                  </span>
                </span>
              </span>
              <span className="hidden shrink-0 md:block">
                <StatusPill status={status} />
              </span>
              <span className="shrink-0 whitespace-nowrap text-right text-[11px] text-sentinel-faint">
                <TimeAgo timestamp={a.createdAt} />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
