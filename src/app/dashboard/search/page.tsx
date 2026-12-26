import Link from "next/link";
import { isIP } from "node:net";
import { listRecentAlerts, listRecentEvents } from "@/lib/server/events";
import { requireSessionUser } from "@/lib/server/session";
import { SeverityBadge } from "@/app/dashboard/_components/SeverityBadge";
import { TimeAgo } from "@/app/dashboard/_components/TimeAgo";
import { Icon } from "@/app/dashboard/_components/Icon";
import type { AlertItem, SecurityEvent } from "@/lib/types";

export const dynamic = "force-dynamic";

const MAX_QUERY = 120;

function matches(needle: string, values: Array<string | null | undefined>): boolean {
  return values.some((v) => typeof v === "string" && v.toLowerCase().includes(needle));
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<React.ReactElement> {
  await requireSessionUser();
  const params = await searchParams;
  const raw = Array.isArray(params.q) ? params.q[0] : params.q;
  const query = (raw ?? "").trim().slice(0, MAX_QUERY);
  const needle = query.toLowerCase();
  const ip = isIP(query) ? query : null;

  let events: SecurityEvent[] = [];
  let alerts: AlertItem[] = [];
  if (needle) {
    const [e, a] = await Promise.allSettled([listRecentEvents(300), listRecentAlerts(100)]);
    events = e.status === "fulfilled" ? e.value : [];
    alerts = a.status === "fulfilled" ? a.value : [];
  }
  const matchedEvents = events
    .filter((e) => matches(needle, [e.ip, e.route, e.message, e.type, e.userAgent]))
    .slice(0, 50);
  const matchedAlerts = alerts
    .filter((a) => matches(needle, [a.title, a.source]))
    .slice(0, 20);

  return (
    <div className="space-y-6">
      <div className="page-head flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-headline-md">Search</h1>
          <p className="mt-1 text-sm">
            {query
              ? `Recent events and alerts matching "${query}".`
              : "Type an IP, a path, an alert title or a user agent in the search box."}
          </p>
        </div>
        {ip && (
          <Link href={`/dashboard/investigate?ip=${encodeURIComponent(ip)}`} className="btn-secondary text-xs">
            <Icon name="investigate" className="h-3.5 w-3.5" />
            Open IP investigator
          </Link>
        )}
      </div>

      <section className="surface">
        <header className="card-head">
          <h2 className="card-title">Alerts</h2>
          <span className="badge badge-muted">{matchedAlerts.length}</span>
        </header>
        {matchedAlerts.length === 0 ? (
          <p className="card-body text-sm text-sentinel-muted">
            {query ? "No alert matches." : "Nothing to show yet."}
          </p>
        ) : (
          <ul className="divide-y divide-sentinel-border">
            {matchedAlerts.map((a) => (
              <li key={a.id}>
                <Link
                  prefetch={false}
                  href={`/dashboard/alerts/${a.id}`}
                  className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-sentinel-panelHover/60 md:px-5"
                >
                  <span className={`sev-disc sev-disc-${a.severity}`}>
                    <Icon name="warning" className="h-4 w-4" strokeWidth={2} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium text-sentinel-fg">{a.title}</span>
                    <span className="block truncate font-mono text-[11px] text-sentinel-faint">{a.source}</span>
                  </span>
                  <span className="shrink-0 text-[11px] text-sentinel-faint">
                    <TimeAgo timestamp={a.createdAt} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="surface">
        <header className="card-head">
          <h2 className="card-title">Events</h2>
          <span className="badge badge-muted">{matchedEvents.length}</span>
        </header>
        {matchedEvents.length === 0 ? (
          <p className="card-body text-sm text-sentinel-muted">
            {query ? "No event matches in the last 300 events." : "Nothing to show yet."}
          </p>
        ) : (
          <div className="card-body">
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Severity</th>
                    <th>Type</th>
                    <th>IP</th>
                    <th>Message</th>
                  </tr>
                </thead>
                <tbody>
                  {matchedEvents.map((e) => (
                    <tr key={e.id}>
                      <td className="whitespace-nowrap font-mono text-[11px] text-sentinel-muted">
                        <TimeAgo timestamp={e.createdAt} />
                      </td>
                      <td>
                        <SeverityBadge severity={e.severity} />
                      </td>
                      <td className="font-mono text-[12px] text-sentinel-body">{e.type}</td>
                      <td className="font-mono text-[12px]">
                        {e.ip ? (
                          <Link
                            prefetch={false}
                            href={`/dashboard/investigate?ip=${encodeURIComponent(e.ip)}`}
                            className="text-sentinel-accent hover:underline"
                          >
                            {e.ip}
                          </Link>
                        ) : (
                          <span className="text-sentinel-faint">unknown</span>
                        )}
                      </td>
                      <td className="max-w-[420px] truncate text-[13px] text-sentinel-body">{e.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
