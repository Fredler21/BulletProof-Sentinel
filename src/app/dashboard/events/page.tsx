import { listRecentEvents } from "@/lib/server/events";
import { getFlagsForIps, noteCloudAfterResponse } from "@/lib/server/flags";
import { getGeoForIps } from "@/lib/server/geoip";
import { listProjectsForUser } from "@/lib/server/projects";
import { requireSessionUser } from "@/lib/server/session";
import { FlagChips } from "@/app/dashboard/_components/FlagChip";
import { SeverityBadge } from "@/app/dashboard/_components/SeverityBadge";
import { TimeAgo } from "@/app/dashboard/_components/TimeAgo";
import Link from "next/link";
import type { AttackerFlag } from "@/lib/types";

export const dynamic = "force-dynamic";

function flagFromCountryCode(cc: string | null): string {
  if (!cc || cc.length !== 2) return "";
  const base = 0x1f1e6;
  const code = cc.toUpperCase();
  return String.fromCodePoint(
    base + code.charCodeAt(0) - 65,
    base + code.charCodeAt(1) - 65,
  );
}

export default async function EventsPage(): Promise<React.ReactElement> {
  const user = await requireSessionUser();
  const [events, projects] = await Promise.all([
    listRecentEvents(200),
    listProjectsForUser(user.uid),
  ]);
  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const ips = events.map((e) => e.ip).filter((ip): ip is string => Boolean(ip));
  const geo = await getGeoForIps(ips);
  // Chips are extra: a failed flags read leaves them off instead of breaking the page.
  const flags = await getFlagsForIps(ips).catch(() => new Map<string, AttackerFlag[]>());
  noteCloudAfterResponse(geo);
  return (
    <div className="space-y-6">
      <div className="page-head">
        <h1 className="text-headline-md">Events</h1>
        <p className="mt-1 text-sm">
          The latest 200 events captured across your decoys and embedded sites. Click an IP to
          investigate it, or a project to drill into its attackers.
        </p>
      </div>

      <section className="surface">
        <header className="card-head">
          <h2 className="card-title">Latest events</h2>
          <span className="badge badge-muted">{events.length}</span>
        </header>
        <div className="card-body">
          <div className="table-wrap">
            <table className="table min-w-[960px]">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Severity</th>
                  <th>Project</th>
                  <th>Type</th>
                  <th>Route</th>
                  <th>IP</th>
                  <th>Flags</th>
                  <th>Origin</th>
                  <th>User agent</th>
                  <th>Message</th>
                </tr>
              </thead>
              <tbody>
                {events.map((e) => {
                  const g = e.ip ? geo.get(e.ip) : null;
                  const pid = (e.metadata?.projectId as string | undefined) ?? null;
                  const project = pid ? projectMap.get(pid) : null;
                  return (
                    <tr key={e.id}>
                      <td className="whitespace-nowrap font-mono text-[11px] text-sentinel-muted">
                        <TimeAgo timestamp={e.createdAt} />
                      </td>
                      <td>
                        <SeverityBadge severity={e.severity} />
                      </td>
                      <td className="text-xs">
                        {project ? (
                          <Link
                            prefetch={false}
                            href={`/dashboard/projects/${project.id}`}
                            className="text-sentinel-accent hover:underline"
                          >
                            {project.name}
                          </Link>
                        ) : pid ? (
                          <span className="text-sentinel-muted">{pid.slice(0, 8)}…</span>
                        ) : (
                          <span className="text-sentinel-faint">local</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap font-mono text-xs">{e.type}</td>
                      <td className="max-w-[14rem] truncate font-mono text-xs text-sentinel-body">
                        {e.route ?? ""}
                      </td>
                      <td className="font-mono text-xs">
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
                      <td>
                        <FlagChips flags={e.ip ? flags.get(e.ip) ?? [] : []} />
                      </td>
                      <td className="whitespace-nowrap text-xs text-sentinel-body">
                        {g ? (
                          <span>
                            <span className="mr-1">{flagFromCountryCode(g.countryCode)}</span>
                            {[g.city, g.country].filter(Boolean).join(", ") || ""}
                          </span>
                        ) : (
                          ""
                        )}
                      </td>
                      <td className="max-w-[16rem] truncate text-xs text-sentinel-muted">
                        {e.userAgent ?? ""}
                      </td>
                      <td className="max-w-[24rem] truncate text-[13px] text-sentinel-body">
                        {e.message}
                      </td>
                    </tr>
                  );
                })}
                {events.length === 0 && (
                  <tr>
                    <td colSpan={10} className="py-6 text-center text-sm text-sentinel-muted">
                      No events yet. Trigger a honeypot or sign in to generate one.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
