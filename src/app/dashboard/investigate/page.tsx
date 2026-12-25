import Link from "next/link";
import { investigateIp, normalizeIp } from "@/lib/server/investigate";
import { currentUserCanRespond } from "@/lib/server/roles";
import { requireSessionUser } from "@/lib/server/session";
import { FlagChips } from "@/app/dashboard/_components/FlagChip";
import { Icon } from "@/app/dashboard/_components/Icon";
import { SeverityBadge } from "@/app/dashboard/_components/SeverityBadge";
import { TimeAgo } from "@/app/dashboard/_components/TimeAgo";
import { InvestigateActions } from "@/app/dashboard/investigate/_components/InvestigateActions";

export const dynamic = "force-dynamic";

function SearchForm({ value }: { value: string }): React.ReactElement {
  return (
    <form method="get" action="/dashboard/investigate" className="surface p-4">
      <label htmlFor="ip" className="kv-label">
        IP address
      </label>
      <div className="mt-1 flex flex-col gap-2 sm:flex-row">
        <input
          id="ip"
          name="ip"
          defaultValue={value}
          placeholder="203.0.113.5 or 2001:db8::1"
          autoComplete="off"
          spellCheck={false}
          className="input font-mono"
        />
        <button type="submit" className="btn-primary shrink-0">
          <Icon name="search" className="h-4 w-4" />
          Look up
        </button>
      </div>
      <p className="mt-2 text-xs text-sentinel-faint">
        Pulls together every event, alert, block and location Sentinel has for one address.
      </p>
    </form>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }): React.ReactElement {
  return (
    <div className="surface p-4">
      <p className="kv-label">{label}</p>
      <p className="mt-1 text-lg font-semibold text-sentinel-fg">{value}</p>
    </div>
  );
}

export default async function InvestigatePage({
  searchParams,
}: {
  searchParams: Promise<{ ip?: string | string[] }>;
}): Promise<React.ReactElement> {
  await requireSessionUser();
  const params = await searchParams;
  const raw = Array.isArray(params.ip) ? params.ip[0] : params.ip ?? "";
  const ip = normalizeIp(raw);
  const invalid = raw.trim() !== "" && !ip;

  const [dossier, canRespond] = await Promise.all([
    ip ? investigateIp(ip) : Promise.resolve(null),
    currentUserCanRespond(),
  ]);

  return (
    <div className="space-y-6">
      <div className="page-head">
        <h1 className="text-headline-md">IP investigator</h1>
        <p className="mt-1 text-sm text-sentinel-muted">
          One page per attacker: what they touched, when, from where, and whether they are blocked.
        </p>
      </div>

      <SearchForm value={raw} />

      {invalid && (
        <p role="alert" className="rounded-md border border-sev-critical/40 bg-sev-critical/10 px-3 py-2 text-sm text-sev-critical">
          &ldquo;{raw.slice(0, 80)}&rdquo; is not a valid IP address. Enter an IPv4 address like 203.0.113.5 or an IPv6 address.
        </p>
      )}

      {dossier && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-mono text-xl font-semibold text-sentinel-fg">{dossier.ip}</h2>
              {dossier.maxSeverity && <SeverityBadge severity={dossier.maxSeverity} />}
              {dossier.blocked ? (
                <span className="badge badge-critical">Blocked</span>
              ) : (
                <span className="badge badge-muted">Not blocked</span>
              )}
            </div>
            <InvestigateActions ip={dossier.ip} blocked={!!dossier.blocked} canRespond={canRespond} />
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Events" value={dossier.eventCount} />
            <Stat label="Alerts raised" value={dossier.alerts.length} />
            <Stat
              label="First seen"
              value={dossier.firstSeenAt ? <TimeAgo timestamp={dossier.firstSeenAt} /> : "never"}
            />
            <Stat
              label="Last seen"
              value={dossier.lastSeenAt ? <TimeAgo timestamp={dossier.lastSeenAt} /> : "never"}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="kv-label">Flags</span>
            {dossier.flags.length > 0 ? (
              <FlagChips flags={dossier.flags} max={6} />
            ) : (
              <span className="text-sm text-sentinel-muted">No flags</span>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="surface p-5">
              <h3 className="text-sm font-medium text-sentinel-fg">Where it comes from</h3>
              <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                <dt className="kv-label">Location</dt>
                <dd className="text-sentinel-body">
                  {dossier.geo
                    ? [dossier.geo.city, dossier.geo.region, dossier.geo.country].filter(Boolean).join(", ") || "Unknown"
                    : "Unknown"}
                </dd>
                <dt className="kv-label">Network</dt>
                <dd className="text-sentinel-body">
                  {dossier.geo?.org ?? "Unknown"}
                  {dossier.geo?.asn ? <span className="ml-2 font-mono text-xs text-sentinel-muted">{dossier.geo.asn}</span> : null}
                </dd>
                <dt className="kv-label">Reverse DNS</dt>
                <dd className="break-all font-mono text-xs text-sentinel-body">
                  {dossier.reverseDns.length > 0 ? dossier.reverseDns.join(", ") : "No PTR record"}
                </dd>
                <dt className="kv-label">Block status</dt>
                <dd className="text-sentinel-body">
                  {dossier.blocked ? (
                    <>
                      {dossier.blocked.reason}
                      <span className="ml-2 text-xs text-sentinel-muted">
                        since <TimeAgo timestamp={dossier.blocked.createdAt} />,{" "}
                        {dossier.blocked.expiresAt ? `until ${new Date(dossier.blocked.expiresAt).toLocaleString()}` : "permanent"}
                      </span>
                    </>
                  ) : (
                    "Allowed"
                  )}
                </dd>
              </dl>
            </section>

            <section className="surface p-5">
              <h3 className="text-sm font-medium text-sentinel-fg">What it touched</h3>
              {dossier.topRoutes.length === 0 ? (
                <p className="mt-3 text-sm text-sentinel-muted">No recorded requests from this address.</p>
              ) : (
                <ul className="mt-3 space-y-1.5">
                  {dossier.topRoutes.map((r) => (
                    <li key={r.route} className="flex items-center justify-between gap-3 text-sm">
                      <span className="truncate font-mono text-xs text-sentinel-accent">{r.route}</span>
                      <span className="shrink-0 font-mono text-xs text-sentinel-muted">{r.count}×</span>
                    </li>
                  ))}
                </ul>
              )}
              {dossier.typeCounts.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {dossier.typeCounts.map((t) => (
                    <span key={t.type} className="badge badge-muted">
                      {t.type} · {t.count}
                    </span>
                  ))}
                </div>
              )}
            </section>
          </div>

          {dossier.userAgents.length > 0 && (
            <section className="surface p-5">
              <h3 className="text-sm font-medium text-sentinel-fg">User agents</h3>
              <ul className="mt-3 space-y-1">
                {dossier.userAgents.map((ua) => (
                  <li key={ua} className="break-all font-mono text-xs text-sentinel-body">
                    {ua}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="surface overflow-hidden">
            <header className="border-b border-sentinel-border px-5 py-3">
              <h3 className="text-sm font-medium text-sentinel-fg">Recent events</h3>
            </header>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-sentinel-muted">
                  <tr>
                    <th className="px-5 py-3">Time</th>
                    <th className="px-5 py-3">Severity</th>
                    <th className="px-5 py-3">Type</th>
                    <th className="px-5 py-3">Route</th>
                    <th className="px-5 py-3">Message</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-sentinel-border/60">
                  {dossier.events.map((e) => (
                    <tr key={e.id}>
                      <td className="whitespace-nowrap px-5 py-2 text-xs text-sentinel-muted">
                        <TimeAgo timestamp={e.createdAt} />
                      </td>
                      <td className="px-5 py-2">
                        <SeverityBadge severity={e.severity} />
                      </td>
                      <td className="px-5 py-2 font-mono text-xs text-sentinel-body">{e.type}</td>
                      <td className="px-5 py-2 font-mono text-xs text-sentinel-accent">{e.route ?? "-"}</td>
                      <td className="max-w-md truncate px-5 py-2 text-sentinel-body">{e.message}</td>
                    </tr>
                  ))}
                  {dossier.events.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-5 py-6 text-center text-sm text-sentinel-muted">
                        Nothing recorded from this address yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {dossier.alerts.length > 0 && (
            <section className="surface p-5">
              <h3 className="text-sm font-medium text-sentinel-fg">Alerts raised</h3>
              <ul className="mt-3 divide-y divide-sentinel-border/60">
                {dossier.alerts.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <SeverityBadge severity={a.severity} />
                      <span className="truncate text-sm text-sentinel-body">{a.title}</span>
                    </div>
                    <Link prefetch={false} href={`/dashboard/alerts/${a.id}`} className="text-xs text-sentinel-accent hover:underline">
                      Open alert
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {!dossier && !invalid && (
        <div className="rounded-lg border border-dashed border-sentinel-border bg-sentinel-panel/40 p-6 text-center text-sm text-sentinel-muted">
          Paste an address from the events list or an alert to start.
        </div>
      )}
    </div>
  );
}
