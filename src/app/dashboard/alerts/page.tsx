import Link from "next/link";
import { listRecentAlerts } from "@/lib/server/events";
import { SeverityBadge } from "@/app/dashboard/_components/SeverityBadge";
import { TimeAgo } from "@/app/dashboard/_components/TimeAgo";
import { StatusPill } from "@/app/dashboard/alerts/_components/StatusPill";
import type { AlertStatus, ThreatSeverity } from "@/lib/types";

export const dynamic = "force-dynamic";

const RAIL: Record<ThreatSeverity, string> = {
  critical: "border-l-sev-critical",
  high: "border-l-sev-high",
  medium: "border-l-sev-medium",
  low: "border-l-sev-low",
};

export default async function AlertsPage(): Promise<React.ReactElement> {
  const alerts = await listRecentAlerts(100);
  const open = alerts.filter((a) => (a.status ?? "open") !== "resolved").length;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-headline-md text-sentinel-fg">Alerts</h1>
          <p className="mt-1 text-sm text-sentinel-muted">
            High and critical events that need a decision. Open one to assign it,
            add notes, or block the source.
          </p>
        </div>
        <span className="badge badge-muted">
          {open} open of {alerts.length}
        </span>
      </div>

      <ul className="surface divide-y divide-sentinel-border">
        {alerts.map((a) => {
          const status: AlertStatus = a.status ?? "open";
          return (
            <li key={a.id}>
              <Link
                href={`/dashboard/alerts/${a.id}`}
                className={`block border-l-2 px-4 py-3 transition-colors hover:bg-sentinel-panelHover/60 ${RAIL[a.severity]}`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-medium text-sentinel-fg">{a.title}</p>
                    <p className="mt-1 truncate font-mono text-[11px] text-sentinel-faint">
                      {a.source}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                    {a.assigneeUid && (
                      <span className="badge badge-muted">
                        {a.assigneeName ?? a.assigneeUid.slice(0, 8)}
                      </span>
                    )}
                    {(a.notesCount ?? 0) > 0 && (
                      <span className="badge badge-muted">{a.notesCount} notes</span>
                    )}
                    {a.acknowledged && <span className="badge badge-accent">Acknowledged</span>}
                    <StatusPill status={status} />
                    <SeverityBadge severity={a.severity} />
                    <span className="w-14 text-right font-mono text-[11px] text-sentinel-faint">
                      <TimeAgo timestamp={a.createdAt} />
                    </span>
                  </div>
                </div>
              </Link>
            </li>
          );
        })}
        {alerts.length === 0 && (
          <li className="p-8 text-center">
            <p className="text-sm text-sentinel-body">No alerts yet.</p>
            <p className="mt-1 text-xs text-sentinel-muted">
              Alerts appear here as soon as a high or critical event is recorded.
            </p>
          </li>
        )}
      </ul>
    </div>
  );
}
