import Link from "next/link";
import { listBlockedIps } from "@/lib/server/blocklist";
import { listRecentAlerts, listRecentEvents } from "@/lib/server/events";
import { listTraps } from "@/lib/server/honeypots";
import { getLiveSnapshot } from "@/lib/server/liveSnapshot";
import { currentUserCanRespond } from "@/lib/server/roles";
import { requireSessionUser } from "@/lib/server/session";
import type { LiveStatsPayload } from "@/lib/liveTypes";
import type { AlertItem, HoneypotTrap, SecurityEvent } from "@/lib/types";
import { AttackMap } from "@/app/dashboard/_components/AttackMap";
import { FlagChips } from "@/app/dashboard/_components/FlagChip";
import { Icon } from "@/app/dashboard/_components/Icon";
import { SeverityBadge } from "@/app/dashboard/_components/SeverityBadge";
import { TimeAgo } from "@/app/dashboard/_components/TimeAgo";
import { BlockIpButton } from "@/app/dashboard/alerts/_components/BlockIpButton";
import { StatusPill } from "@/app/dashboard/alerts/_components/StatusPill";
import { flagFromCountryCode } from "@/app/dashboard/live/_components/format";

export const dynamic = "force-dynamic";

const DAY_MS = 24 * 60 * 60 * 1000;

export default async function DashboardOverview(): Promise<React.ReactElement> {
  await requireSessionUser();
  // 100 alerts, the same read (and cache entry) as the bell in the layout, so
  // the open count here and on the bell agree.
  const [snapResult, alertsResult, trapsResult, eventsResult] = await Promise.allSettled([
    getLiveSnapshot(),
    listRecentAlerts(100),
    listTraps(),
    listRecentEvents(8),
  ]);
  const [canRespond, blocked] = await Promise.all([
    currentUserCanRespond().catch(() => false),
    listBlockedIps().catch(() => []),
  ]);
  const blockedIps = new Set(blocked.map((b) => b.ip));
  const snap: LiveStatsPayload | null = snapResult.status === "fulfilled" ? snapResult.value : null;
  const alerts: AlertItem[] = alertsResult.status === "fulfilled" ? alertsResult.value : [];
  const traps: HoneypotTrap[] = trapsResult.status === "fulfilled" ? trapsResult.value : [];
  const events: SecurityEvent[] = eventsResult.status === "fulfilled" ? eventsResult.value : [];
  const degraded = [snapResult, alertsResult, trapsResult, eventsResult].some(
    (r) => r.status === "rejected",
  );
  const openAlerts = alerts.filter((a) => (a.status ?? "open") !== "resolved");
  const criticalOpen = openAlerts.filter((a) => a.severity === "critical").length;
  const honeypotHits = traps.reduce((sum, t) => sum + (t.hits ?? 0), 0);
  const now = Date.now();
  const mapSources = snap?.mapSources ?? [];
  const countries = <CountryRows countries={snap?.topCountries.slice(0, 5) ?? []} />;

  return (
    <div className="space-y-6">
      <div className="page-head flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-headline-md">Overview</h1>
          <p className="mt-1 text-sm">What attackers touched in the last 24 hours, and what needs a decision.</p>
        </div>
        <Link href="/dashboard/live" className="btn-secondary text-xs">
          <Icon name="live" className="h-3.5 w-3.5" />
          Open live console
        </Link>
      </div>

      {degraded && (
        <p className="rounded-md border border-sev-medium/40 bg-sev-medium/10 px-3 py-2 text-xs text-sev-medium">
          Some data could not be loaded from Firestore. Counts below may be incomplete.
        </p>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="surface lg:col-span-4 lg:row-span-2" aria-labelledby="threat-picture">
          <header className="card-head">
            <h2 id="threat-picture" className="card-title">
              Threat picture
            </h2>
            <span className="text-[11px] text-sentinel-faint">last 24 hours</span>
          </header>
          <div className="card-body">
            <p className="font-display text-[32px] leading-none text-sentinel-accent tabular-nums">
              {(snap?.eventsLast24h ?? 0).toLocaleString()}
              {snap?.capped24h ? "+" : ""}
            </p>
            <p className="mt-1 text-[12px] text-sentinel-muted">events recorded</p>
            <div className="mt-4">
              <AreaChart points={snap?.perHour24 ?? new Array<number>(24).fill(0)} />
            </div>
            <dl className="mt-5 grid grid-cols-2 gap-3">
              <MiniStat label="Honeypot hits" value={honeypotHits} />
              <MiniStat label="Unique attackers" value={snap?.sourcesLast24h ?? 0} />
              <MiniStat label="Brute force flags" value={snap?.bruteForceFlags24h ?? 0} />
              <MiniStat label="Flood alerts" value={snap?.floodAlerts24h ?? 0} />
            </dl>
          </div>
        </section>

        <section className="surface lg:col-span-4" aria-labelledby="open-alerts">
          <header className="card-head">
            <h2 id="open-alerts" className="card-title">
              Open alerts
            </h2>
            <Link href="/dashboard/alerts" className="btn-ghost text-[12px]">
              View all
            </Link>
          </header>
          <div className="card-body">
            <div className="flex items-baseline gap-3">
              <span className="font-display text-[28px] leading-none text-sentinel-fg tabular-nums">
                {openAlerts.length > 99 ? "99+" : openAlerts.length}
              </span>
              {criticalOpen > 0 && <span className="badge badge-critical">{criticalOpen} critical</span>}
            </div>
            <AlertRows alerts={openAlerts.slice(0, 3)} />
          </div>
        </section>

        <section className="surface lg:col-span-4" aria-labelledby="where-from">
          <header className="card-head">
            <h2 id="where-from" className="card-title">
              Where attacks come from
            </h2>
          </header>
          <div className="card-body">
            <AttackMap
              sources={mapSources}
              height={220}
              legend={"Last 24 hours · " + mapSources.length + (mapSources.length === 1 ? " source" : " sources")}
              fallback={countries}
            />
            {/* Phones under 480px get the list as the map's fallback instead. */}
            <div className="hidden min-[480px]:block">{countries}</div>
          </div>
        </section>

        <section className="surface lg:col-span-8" aria-labelledby="top-attackers">
          <header className="card-head">
            <h2 id="top-attackers" className="card-title">
              Top attackers
            </h2>
            <Link href="/dashboard/blocklist" className="btn-ghost text-[12px]">
              Blocklist
            </Link>
          </header>
          <div className="card-body">
            <AttackerTable sources={snap?.topSources24h ?? []} canRespond={canRespond} blockedIps={blockedIps} />
          </div>
        </section>

        <section className="surface lg:col-span-4" aria-labelledby="decoys">
          <header className="card-head">
            <h2 id="decoys" className="card-title">
              Decoys
            </h2>
            <Link href="/dashboard/honeypots" className="btn-ghost text-[12px]">
              Manage
            </Link>
          </header>
          <div className="card-body">
            {traps.length === 0 ? (
              <p className="text-sm text-sentinel-muted">No decoys registered yet.</p>
            ) : (
              <ul className="divide-y divide-sentinel-border">
                {traps.map((t) => {
                  const hot = Boolean(t.lastHitAt && now - t.lastHitAt < DAY_MS);
                  return (
                    <li key={t.id} className="flex items-center gap-3 py-2">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${hot ? "bg-sentinel-accent" : "bg-sentinel-faint/40"}`}
                        aria-label={hot ? "Hit in the last 24 hours" : "Quiet"}
                      />
                      <Link prefetch={false} href={`/dashboard/honeypots/${t.id}`} className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-sentinel-fg">{t.name}</span>
                        <span className="block truncate font-mono text-[11px] text-sentinel-faint">{t.path}</span>
                      </Link>
                      <span className="shrink-0 font-mono text-[12px] text-sentinel-muted tabular-nums">
                        {(t.hits ?? 0).toLocaleString()}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>

        <section className="surface lg:col-span-12" aria-labelledby="live-stream">
          <header className="card-head">
            <h2 id="live-stream" className="card-title flex items-center gap-2">
              <span className="h-2 w-2 animate-pulse rounded-full bg-sentinel-accent" aria-hidden="true" />
              Live stream
            </h2>
            <Link href="/dashboard/live" className="btn-ghost text-[12px]">
              Open live console
            </Link>
          </header>
          <div className="card-body">
            <EventTable events={events} />
          </div>
        </section>
      </div>
    </div>
  );
}

/** Gold area chart. Same path construction as the live console sparkline. */
function AreaChart({ points }: { points: number[] }): React.ReactElement {
  const w = 120;
  const h = 40;
  const max = Math.max(1, ...points);
  const step = points.length > 1 ? w / (points.length - 1) : w;
  const d = points
    .map((v, i) => `${i === 0 ? "M" : "L"}${(i * step).toFixed(1)},${(h - (v / max) * (h - 2) - 1).toFixed(1)}`)
    .join(" ");
  const area = `${d} L${w},${h} L0,${h} Z`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-24 w-full" preserveAspectRatio="none" role="img" aria-label="Events per hour, last 24 hours">
      <path d={area} fill="rgb(var(--s-accent) / 0.15)" />
      <path
        d={d}
        fill="none"
        stroke="rgb(var(--s-accent))"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function MiniStat({ label, value }: { label: string; value: number }): React.ReactElement {
  return (
    <div className="rounded-md border border-sentinel-border px-3 py-2.5">
      <dt className="text-[11px] text-sentinel-muted">{label}</dt>
      <dd className="mt-1 font-mono text-[20px] leading-none text-sentinel-fg tabular-nums">
        {value.toLocaleString()}
      </dd>
    </div>
  );
}

function CountryRows({
  countries,
}: {
  countries: { countryCode: string; country: string | null; count: number }[];
}): React.ReactElement {
  if (countries.length === 0) {
    return <p className="mt-4 text-sm text-sentinel-muted">No located sources yet.</p>;
  }
  const max = Math.max(1, ...countries.map((c) => c.count));
  return (
    <ul className="mt-4 space-y-2">
      {countries.map((c) => (
        <li key={c.countryCode} className="flex items-center gap-3 text-[12px]">
          <span className="w-5 shrink-0 text-[14px]">{flagFromCountryCode(c.countryCode)}</span>
          <span className="w-24 shrink-0 truncate text-sentinel-body">{c.country ?? c.countryCode}</span>
          <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-sentinel-border">
            <span
              className="block h-full rounded-full bg-sentinel-accent"
              style={{ width: `${Math.max(4, Math.round((c.count / max) * 100))}%` }}
            />
          </span>
          <span className="w-8 shrink-0 text-right font-mono text-sentinel-muted tabular-nums">{c.count}</span>
        </li>
      ))}
    </ul>
  );
}

function AttackerTable({
  sources,
  canRespond,
  blockedIps,
}: {
  sources: LiveStatsPayload["topSources24h"];
  /** Viewers see no block control. */
  canRespond: boolean;
  blockedIps: Set<string>;
}): React.ReactElement {
  if (sources.length === 0) {
    return <p className="text-sm text-sentinel-muted">No source addresses yet.</p>;
  }
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>IP</th>
            <th>Org</th>
            <th>Country</th>
            <th>Events</th>
            <th>Flags</th>
            <th>Last seen</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {sources.map((s) => (
            <tr key={s.ip}>
              <td className="font-mono text-[12px]">
                <span className="flex items-center gap-2">
                  <span className={`h-2 w-2 shrink-0 rounded-full bg-sev-${s.worst}`} aria-label={s.worst} />
                  <Link
                    prefetch={false}
                    href={`/dashboard/investigate?ip=${encodeURIComponent(s.ip)}`}
                    className="text-sentinel-fg hover:text-sentinel-accent"
                  >
                    {s.ip}
                  </Link>
                </span>
              </td>
              <td className="max-w-[160px] truncate text-[12px] text-sentinel-body">{s.org ?? ""}</td>
              <td className="text-[14px]">{flagFromCountryCode(s.countryCode)}</td>
              <td className="font-mono text-[12px] tabular-nums">{s.count}</td>
              <td>
                <FlagChips flags={s.flags} />
              </td>
              <td className="whitespace-nowrap font-mono text-[11px] text-sentinel-muted">
                <TimeAgo timestamp={s.lastSeen} />
              </td>
              <td>
                <span className="flex items-center gap-2">
                  <Link
                    prefetch={false}
                    href={`/dashboard/investigate?ip=${encodeURIComponent(s.ip)}`}
                    className="btn-ghost text-[12px]"
                  >
                    Investigate
                  </Link>
                  {blockedIps.has(s.ip) ? (
                    <span className="badge badge-critical">Blocked</span>
                  ) : canRespond ? (
                    <BlockIpButton ip={s.ip} reason="Blocked from the Overview" ttlHours={24} />
                  ) : null}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AlertRows({ alerts }: { alerts: AlertItem[] }): React.ReactElement {
  if (alerts.length === 0) {
    return (
      <div className="mt-4 flex items-center gap-3">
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
    <ul className="mt-4 divide-y divide-sentinel-border">
      {alerts.map((a) => (
        <li key={a.id}>
          <Link
            prefetch={false}
            href={`/dashboard/alerts/${a.id}`}
            className="flex items-center gap-3 py-2.5 transition-colors hover:bg-sentinel-panelHover/60"
          >
            <SeverityBadge severity={a.severity} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium text-sentinel-fg">{a.title}</span>
              <span className="block truncate text-[11px] text-sentinel-faint">
                {a.assigneeName ?? "Unassigned"}
              </span>
            </span>
            <StatusPill status={a.status ?? "open"} />
            <span className="shrink-0 whitespace-nowrap text-[11px] text-sentinel-faint">
              <TimeAgo timestamp={a.createdAt} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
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
              <td className="max-w-[360px] truncate text-[13px] text-sentinel-body">{e.message}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
