import { listRecentAlerts, listRecentEvents } from "@/lib/server/events";
import { listTraps } from "@/lib/server/honeypots";
import { listProjectsForUser } from "@/lib/server/projects";
import { requireSessionUser } from "@/lib/server/session";
import Link from "next/link";

export const dynamic = "force-dynamic";

import type {
  AlertItem,
  DashboardStats,
  HoneypotProject,
  HoneypotTrap,
  SecurityEvent,
  ThreatSeverity,
} from "@/lib/types";
import { SeverityBadge } from "@/app/dashboard/_components/SeverityBadge";
import { TimeAgo } from "@/app/dashboard/_components/TimeAgo";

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

export default async function DashboardOverview(): Promise<React.ReactElement> {
  const user = await requireSessionUser();
  const [eventsResult, trapsResult, alertsResult, projectsResult] =
    await Promise.allSettled([
      listRecentEvents(50),
      listTraps(),
      listRecentAlerts(10),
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

  // Recent attacker IPs per project (from in-memory events).
  const projectAttackers = new Map<string, { ip: string; lastSeen: number }[]>();
  for (const e of events) {
    const meta =
      e.metadata && typeof e.metadata === "object" ? e.metadata : null;
    const pidRaw = meta ? (meta as Record<string, unknown>).projectId : null;
    const pid = typeof pidRaw === "string" ? pidRaw : null;
    if (!pid || !e.ip) continue;
    const list = projectAttackers.get(pid) ?? [];
    if (!list.some((x) => x.ip === e.ip)) {
      list.push({ ip: e.ip, lastSeen: e.createdAt });
      projectAttackers.set(pid, list);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-headline-md text-sentinel-fg">Overview</h1>
          <p className="mt-1 text-sm text-sentinel-muted">
            What attackers touched in the last 50 events, and what needs a decision.
          </p>
        </div>
        <Link href="/dashboard/live" className="btn-secondary text-xs">
          Open live console
        </Link>
      </div>

      {degraded && (
        <p className="rounded-md border border-sev-medium/40 bg-sev-medium/10 px-3 py-2 text-xs text-sev-medium">
          Some data could not be loaded from Firestore. Counts below may be incomplete.
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Events" value={stats.totalEvents} caption="last 50 recorded" />
        <StatCard
          label="High or critical"
          value={stats.highSeverityEvents}
          caption="need triage"
          tone="danger"
        />
        <StatCard
          label="Trap hits"
          value={stats.honeypotHits}
          caption="all built-in decoys"
          tone="warn"
        />
        <StatCard label="Distinct IPs" value={stats.uniqueIps} caption="in recent events" />
      </div>

      {projects.length > 0 && (
        <Panel title="Your honeypot projects">
          <ProjectGrid projects={projects} attackers={projectAttackers} />
        </Panel>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Panel title="Recent events" className="lg:col-span-2" href="/dashboard/events">
          <EventTable events={events.slice(0, 12)} />
        </Panel>
        <Panel title="Open alerts" href="/dashboard/alerts">
          <AlertList alerts={alerts} />
        </Panel>
      </div>
    </div>
  );
}

function ProjectGrid({
  projects,
  attackers,
}: {
  projects: HoneypotProject[];
  attackers: Map<string, { ip: string; lastSeen: number }[]>;
}): React.ReactElement {
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {projects.map((p) => {
        const ips = (attackers.get(p.id) ?? [])
          .sort((a, b) => b.lastSeen - a.lastSeen)
          .slice(0, 4);
        return (
          <Link
            key={p.id}
            href={`/dashboard/projects/${p.id}`}
            className="surface surface-hover group p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-sentinel-fg group-hover:text-sentinel-accent">
                  {p.name}
                </p>
                <p className="truncate font-mono text-[11px] text-sentinel-muted">
                  {p.domain ?? "no domain set"}
                </p>
              </div>
              <span className="badge badge-muted">{p.hits} hits</span>
            </div>
            <div className="mt-3 space-y-1">
              {ips.length === 0 ? (
                <p className="text-[12px] text-sentinel-faint">No attacker IPs yet.</p>
              ) : (
                ips.map((a) => (
                  <p key={a.ip} className="font-mono text-[12px] text-sentinel-body">
                    {a.ip}
                  </p>
                ))
              )}
            </div>
          </Link>
        );
      })}
    </div>
  );
}

function StatCard({
  label,
  value,
  caption,
  tone = "default",
}: {
  label: string;
  value: number;
  caption: string;
  tone?: "default" | "danger" | "warn";
}): React.ReactElement {
  const accent =
    tone === "danger"
      ? "text-sev-critical"
      : tone === "warn"
        ? "text-sev-medium"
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

function Panel({
  title,
  children,
  className,
  href,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
  href?: string;
}): React.ReactElement {
  return (
    <section className={`surface ${className ?? ""}`}>
      <header className="flex items-center justify-between border-b border-sentinel-border px-5 py-3">
        <h2 className="text-title-md text-sentinel-fg">{title}</h2>
        {href && (
          <Link href={href} className="text-[12px] font-medium text-sentinel-accent hover:underline">
            View all
          </Link>
        )}
      </header>
      <div className="p-5">{children}</div>
    </section>
  );
}

function EventTable({
  events,
}: {
  events: SecurityEvent[];
}): React.ReactElement {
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
    <div className="-mx-5 -mb-5 overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-[11px] text-sentinel-faint">
          <tr className="border-b border-sentinel-border">
            <th className="px-5 py-2 font-medium">Time</th>
            <th className="px-2 py-2 font-medium">Severity</th>
            <th className="px-2 py-2 font-medium">Type</th>
            <th className="px-2 py-2 font-medium">IP</th>
            <th className="px-5 py-2 font-medium">Message</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-sentinel-border/60">
          {events.map((e) => (
            <tr key={e.id} className="transition-colors hover:bg-sentinel-panelHover/50">
              <td className="whitespace-nowrap px-5 py-2.5 font-mono text-[11px] text-sentinel-muted">
                <TimeAgo timestamp={e.createdAt} />
              </td>
              <td className="px-2 py-2.5">
                <SeverityBadge severity={e.severity as ThreatSeverity} />
              </td>
              <td className="px-2 py-2.5 font-mono text-[12px] text-sentinel-body">{e.type}</td>
              <td className="px-2 py-2.5 font-mono text-[12px] text-sentinel-accent">
                {e.ip ?? "n/a"}
              </td>
              <td className="max-w-0 truncate px-5 py-2.5 text-[13px] text-sentinel-body">
                {e.message}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AlertList({
  alerts,
}: {
  alerts: AlertItem[];
}): React.ReactElement {
  if (alerts.length === 0) {
    return (
      <div className="py-6 text-center">
        <p className="text-sm text-sentinel-body">No open alerts.</p>
        <p className="mt-1 text-xs text-sentinel-muted">
          High and critical events create alerts automatically.
        </p>
      </div>
    );
  }
  return (
    <ul className="space-y-2">
      {alerts.map((a) => (
        <li key={a.id}>
          <Link
            href={`/dashboard/alerts/${a.id}`}
            className="surface-hover block rounded-md border border-sentinel-border bg-sentinel-bg/60 p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <SeverityBadge severity={a.severity} />
              <span className="font-mono text-[11px] text-sentinel-faint">
                <TimeAgo timestamp={a.createdAt} />
              </span>
            </div>
            <p className="mt-2 text-[13px] leading-snug text-sentinel-fg">{a.title}</p>
            <p className="mt-1 truncate font-mono text-[11px] text-sentinel-faint">{a.source}</p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
