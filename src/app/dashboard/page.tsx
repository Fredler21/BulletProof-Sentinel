import Link from "next/link";
import { listRecentAlerts, listRecentEvents } from "@/lib/server/events";
import { listTraps } from "@/lib/server/honeypots";
import { listProjectsForUser } from "@/lib/server/projects";
import { requireSessionUser } from "@/lib/server/session";
import type {
  AlertItem,
  DashboardStats,
  HoneypotProject,
  HoneypotTrap,
  SecurityEvent,
} from "@/lib/types";
import { Icon } from "@/app/dashboard/_components/Icon";
import { SeverityBadge } from "@/app/dashboard/_components/SeverityBadge";
import { TimeAgo } from "@/app/dashboard/_components/TimeAgo";
import { StatusPill } from "@/app/dashboard/alerts/_components/StatusPill";

export const dynamic = "force-dynamic";

const DAY_MS = 24 * 60 * 60 * 1000;

function computeStats(events: SecurityEvent[], traps: HoneypotTrap[]): DashboardStats {
  const ips = new Set<string>();
  let high = 0;
  for (const e of events) {
    if (e.ip) ips.add(e.ip);
    if (e.severity === "high" || e.severity === "critical") high += 1;
  }
  const honeypotHits = traps.reduce((sum, t) => sum + (t.hits ?? 0), 0);
  return {
    totalEvents: events.length,
    highSeverityEvents: high,
    honeypotHits,
    uniqueIps: ips.size,
  };
}

function topSources(events: SecurityEvent[], limit = 6): { ip: string; count: number; lastSeen: number; worst: SecurityEvent["severity"] }[] {
  const order = { low: 0, medium: 1, high: 2, critical: 3 } as const;
  const map = new Map<string, { ip: string; count: number; lastSeen: number; worst: SecurityEvent["severity"] }>();
  for (const e of events) {
    if (!e.ip) continue;
    const cur = map.get(e.ip);
    if (!cur) {
      map.set(e.ip, { ip: e.ip, count: 1, lastSeen: e.createdAt, worst: e.severity });
    } else {
      cur.count += 1;
      cur.lastSeen = Math.max(cur.lastSeen, e.createdAt);
      if (order[e.severity] > order[cur.worst]) cur.worst = e.severity;
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || b.lastSeen - a.lastSeen).slice(0, limit);
}

export default async function DashboardOverview(): Promise<React.ReactElement> {
  const user = await requireSessionUser();
  const [eventsResult, trapsResult, alertsResult, projectsResult] =
    await Promise.allSettled([
      listRecentEvents(50),
      listTraps(),
      listRecentAlerts(20),
      listProjectsForUser(user.uid),
    ]);
  const events: SecurityEvent[] =
    eventsResult.status === "fulfilled" ? eventsResult.value : [];
  const traps: HoneypotTrap[] =
    trapsResult.status === "fulfilled" ? trapsResult.value : [];
  const alerts: AlertItem[] =
    alertsResult.status === "fulfilled" ? alertsResult.value : [];
  const projects: HoneypotProject[] =
    projectsResult.status === "fulfilled" ? projectsResult.value : [];
  const stats = computeStats(events, traps);
  const degraded = [eventsResult, trapsResult, alertsResult, projectsResult].some(
    (r) => r.status === "rejected",
  );
  const openAlerts = alerts.filter((a) => (a.status ?? "open") !== "resolved");
  const sources = topSources(events);
  const now = Date.now();

  return (
    <div className="space-y-6">
      <div className="page-head flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-headline-md">Overview</h1>
          <p className="mt-1 text-sm">
            What attackers touched in the last 50 events, and what needs a decision.
          </p>
        </div>
        <Link href="/dashboard/live" className="btn-secondary text-xs">
          <Icon name="live" className="h-3.5 w-3.5" />
          Open live console
        </Link>
      </div>

      {/* The first card floats over the bottom of the band. */}
      <section className="surface shadow-raised" aria-labelledby="open-alerts">
        <header className="card-head">
          <h2 id="open-alerts" className="card-title">
            Open alerts
          </h2>
          <div className="flex items-center gap-2">
            <span className="badge badge-muted">{openAlerts.length} open</span>
            <Link href="/dashboard/alerts" className="btn-ghost text-[12px]">
              View all
            </Link>
          </div>
        </header>
        <AlertRows alerts={openAlerts.slice(0, 6)} />
      </section>

      {degraded && (
        <p className="rounded-md border border-sev-medium/40 bg-sev-medium/10 px-3 py-2 text-xs text-sev-medium">
          Some data could not be loaded from Firestore. Counts below may be incomplete.
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Events" value={stats.totalEvents} caption="last 50 recorded" />
        <StatTile
          label="High or critical"
          value={stats.highSeverityEvents}
          caption="need triage"
          tone="danger"
        />
        <StatTile label="Trap hits" value={stats.honeypotHits} caption="all built-in decoys" tone="warn" />
        <StatTile label="Distinct IPs" value={stats.uniqueIps} caption="in recent events" tone="ok" />
      </div>

      <section className="surface" aria-labelledby="flock">
        <header className="card-head">
          <h2 id="flock" className="card-title">
            Honeypots
          </h2>
          <Link href="/dashboard/honeypots" className="btn-ghost text-[12px]">
            Manage
          </Link>
        </header>
        <div className="card-body">
          {traps.length === 0 && projects.length === 0 ? (
            <p className="text-sm text-sentinel-muted">No decoys registered yet.</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
              {traps.map((t) => (
                <FlockTile
                  key={t.id}
                  href={`/dashboard/honeypots/${t.id}`}
                  icon="honeypots"
                  name={t.name}
                  path={t.path}
                  hits={t.hits ?? 0}
                  hot={Boolean(t.lastHitAt && now - t.lastHitAt < DAY_MS)}
                />
              ))}
              {projects.map((p) => (
                <FlockTile
                  key={p.id}
                  href={`/dashboard/projects/${p.id}`}
                  icon="embed"
                  name={p.name}
                  path={p.domain ?? "embedded site"}
                  hits={p.hits ?? 0}
                  hot={Boolean(p.lastHitAt && now - p.lastHitAt < DAY_MS)}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <section className="surface xl:col-span-2" aria-labelledby="recent-events">
          <header className="card-head">
            <h2 id="recent-events" className="card-title">
              Recent events
            </h2>
            <Link href="/dashboard/events" className="btn-ghost text-[12px]">
              View all
            </Link>
          </header>
          <div className="card-body">
            <EventTable events={events.slice(0, 12)} />
          </div>
        </section>

        <section className="surface" aria-labelledby="top-sources">
          <header className="card-head">
            <h2 id="top-sources" className="card-title">
              Top sources
            </h2>
            <Link href="/dashboard/blocklist" className="btn-ghost text-[12px]">
              Blocklist
            </Link>
          </header>
          {sources.length === 0 ? (
            <p className="card-body text-sm text-sentinel-muted">No source addresses yet.</p>
          ) : (
            <ul className="divide-y divide-sentinel-border">
              {sources.map((s) => (
                <li key={s.ip} className="flex items-center gap-3 px-4 py-2.5 md:px-5">
                  <span className={`h-2 w-2 shrink-0 rounded-full bg-sev-${s.worst}`} />
                  <Link
                    href={`/dashboard/investigate?ip=${encodeURIComponent(s.ip)}`}
                    className="min-w-0 flex-1 truncate font-mono text-[13px] text-sentinel-fg hover:text-sentinel-accent"
                  >
                    {s.ip}
                  </Link>
                  <span className="shrink-0 text-[11px] text-sentinel-faint">
                    <TimeAgo timestamp={s.lastSeen} />
                  </span>
                  <span className="badge badge-muted shrink-0">{s.count}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function AlertRows({ alerts }: { alerts: AlertItem[] }): React.ReactElement {
  if (alerts.length === 0) {
    return (
      <div className="flex items-center gap-3 px-4 py-5 md:px-5">
        <span className="sev-disc sev-disc-healthy">
          <Icon name="check" className="h-4 w-4" strokeWidth={2.2} />
        </span>
        <div>
          <p className="text-sm font-medium text-sentinel-fg">All quiet</p>
          <p className="text-xs text-sentinel-muted">
            No open alerts. The decoys are armed and will raise one the moment something touches them.
          </p>
        </div>
      </div>
    );
  }
  return (
    <ul className="divide-y divide-sentinel-border">
      {alerts.map((a) => (
        <li key={a.id}>
          <Link
            href={`/dashboard/alerts/${a.id}`}
            className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-sentinel-panelHover/60 md:px-5"
          >
            <span className={`sev-disc sev-disc-${a.severity}`} aria-label={a.severity}>
              <Icon name="warning" className="h-4 w-4" strokeWidth={2} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-medium text-sentinel-fg">{a.title}</span>
              <span className="block truncate font-mono text-[11px] text-sentinel-faint">{a.source}</span>
            </span>
            <span className="hidden sm:block">
              <StatusPill status={a.status ?? "open"} />
            </span>
            <span className="shrink-0 whitespace-nowrap text-[11px] text-sentinel-faint">
              <TimeAgo timestamp={a.createdAt} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function FlockTile({
  href,
  icon,
  name,
  path,
  hits,
  hot,
}: {
  href: string;
  icon: "honeypots" | "embed";
  name: string;
  path: string;
  hits: number;
  hot: boolean;
}): React.ReactElement {
  return (
    <Link
      href={href}
      className="surface-hover relative flex flex-col gap-2 surface p-3"
    >
      {hot && (
        <span
          className="absolute right-2 top-2 h-2 w-2 rounded-full bg-sev-critical ring-2 ring-sentinel-panel"
          aria-label="Hit in the last 24 hours"
        />
      )}
      <span className="grid h-8 w-8 place-items-center rounded-full bg-sentinel-accent/12 text-sentinel-accent">
        <Icon name={icon} className="h-4 w-4" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-medium text-sentinel-fg">{name}</span>
        <span className="block truncate font-mono text-[11px] text-sentinel-faint">{path}</span>
      </span>
      <span className="mt-auto flex items-center gap-1.5 text-[11px] text-sentinel-muted">
        <span className={`h-1.5 w-1.5 rounded-full ${hot ? "bg-sev-critical" : "bg-sev-healthy"}`} />
        {hits.toLocaleString()} {hits === 1 ? "hit" : "hits"}
      </span>
    </Link>
  );
}

function StatTile({
  label,
  value,
  caption,
  tone = "default",
}: {
  label: string;
  value: number;
  caption: string;
  tone?: "default" | "danger" | "warn" | "ok";
}): React.ReactElement {
  const accent =
    tone === "danger"
      ? "text-sev-critical"
      : tone === "warn"
        ? "text-sev-high"
        : tone === "ok"
          ? "text-sentinel-accent"
          : "text-sentinel-fg";
  return (
    <div className="surface p-4">
      <p className="text-[12px] font-medium text-sentinel-muted">{label}</p>
      <p className={`mt-2 font-mono text-[28px] font-medium leading-none tabular-nums ${accent}`}>
        {value.toLocaleString()}
      </p>
      <p className="mt-2 text-[11px] text-sentinel-faint">{caption}</p>
    </div>
  );
}

function EventTable({ events }: { events: SecurityEvent[] }): React.ReactElement {
  if (events.length === 0) {
    return (
      <div className="py-6 text-center">
        <p className="text-sm text-sentinel-body">No events yet.</p>
        <p className="mt-1 text-xs text-sentinel-muted">
          Visit a decoy such as /wp-login.php from another browser to see one appear here.
        </p>
      </div>
    );
  }
  return (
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
          {events.map((e) => (
            <tr key={e.id}>
              <td className="whitespace-nowrap font-mono text-[11px] text-sentinel-muted">
                <TimeAgo timestamp={e.createdAt} />
              </td>
              <td>
                <SeverityBadge severity={e.severity} />
              </td>
              <td className="whitespace-nowrap font-mono text-[12px] text-sentinel-body">{e.type}</td>
              <td className="font-mono text-[12px]">
                {e.ip ? (
                  <Link
                    href={`/dashboard/investigate?ip=${encodeURIComponent(e.ip)}`}
                    className="text-sentinel-accent hover:underline"
                  >
                    {e.ip}
                  </Link>
                ) : (
                  <span className="text-sentinel-faint">unknown</span>
                )}
              </td>
              <td className="max-w-[360px] truncate text-[13px] text-sentinel-body">{e.message}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
