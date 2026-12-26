import Link from "next/link";
import { listTraps } from "@/lib/server/honeypots";
import { listProjectsForUser } from "@/lib/server/projects";
import { requireSessionUser } from "@/lib/server/session";
import { Icon } from "@/app/dashboard/_components/Icon";
import { TimeAgo } from "@/app/dashboard/_components/TimeAgo";

export const dynamic = "force-dynamic";

const DAY_MS = 24 * 60 * 60 * 1000;

export default async function HoneypotsPage(): Promise<React.ReactElement> {
  const user = await requireSessionUser();
  const [traps, projects] = await Promise.all([
    listTraps(),
    listProjectsForUser(user.uid),
  ]);
  const now = Date.now();
  const hotTraps = traps.filter((t) => t.lastHitAt && now - t.lastHitAt < DAY_MS).length;
  const totalHits = traps.reduce((s, t) => s + (t.hits ?? 0), 0);

  return (
    <div className="space-y-6">
      <div className="page-head flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-headline-md">Honeypots</h1>
          <p className="mt-1 text-sm">
            Every decoy you have deployed, built in or embedded on your own sites. Open one to see
            who touched it and block them.
          </p>
        </div>
        <Link href="/dashboard/projects" className="btn-secondary text-xs">
          <Icon name="embed" className="h-3.5 w-3.5" />
          Embed on a site
        </Link>
      </div>

      <section className="surface" aria-labelledby="built-in">
        <header className="card-head">
          <div>
            <h2 id="built-in" className="card-title">
              Built-in traps
            </h2>
            <p className="text-[12px] text-sentinel-muted">
              {traps.length} decoys, {totalHits.toLocaleString()} hits, {hotTraps} touched in the last day
            </p>
          </div>
        </header>
        <div className="card-body">
          {traps.length === 0 ? (
            <p className="text-sm text-sentinel-muted">No built-in traps are registered.</p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {traps.map((t) => {
                const hot = Boolean(t.lastHitAt && now - t.lastHitAt < DAY_MS);
                return (
                  <Link
                    prefetch={false}
                    key={t.id}
                    href={`/dashboard/honeypots/${t.id}`}
                    className="surface-hover group relative flex gap-3 surface p-4"
                  >
                    {hot && (
                      <span
                        className="absolute right-3 top-3 h-2 w-2 rounded-full bg-sev-critical ring-2 ring-sentinel-panel"
                        aria-label="Hit in the last 24 hours"
                      />
                    )}
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sentinel-accent/12 text-sentinel-accent">
                      <Icon name="honeypots" className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-[14px] font-semibold text-sentinel-fg group-hover:text-sentinel-accent">
                          {t.name}
                        </span>
                        <span className="badge badge-muted shrink-0">{t.kind}</span>
                      </span>
                      <span className="mt-0.5 block truncate font-mono text-[11px] text-sentinel-faint">
                        {t.path}
                      </span>
                      <span className="mt-2 block text-[12px] leading-relaxed text-sentinel-muted">
                        {t.description}
                      </span>
                      <span className="mt-3 flex items-center gap-3 text-[11px] text-sentinel-muted">
                        <span className="flex items-center gap-1.5">
                          <span className={`h-1.5 w-1.5 rounded-full ${hot ? "bg-sev-critical" : "bg-sev-healthy"}`} />
                          {(t.hits ?? 0).toLocaleString()} hits
                        </span>
                        {t.lastHitAt && (
                          <span>
                            last <TimeAgo timestamp={t.lastHitAt} />
                          </span>
                        )}
                      </span>
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <section className="surface" aria-labelledby="embedded">
        <header className="card-head">
          <div>
            <h2 id="embedded" className="card-title">
              Embedded on your sites
            </h2>
            <p className="text-[12px] text-sentinel-muted">
              Decoy login pages served from your own domains through the Embed API.
            </p>
          </div>
          <Link href="/dashboard/projects" className="btn-ghost text-[12px]">
            Manage projects
          </Link>
        </header>
        <div className="card-body">
          {projects.length === 0 ? (
            <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
              <p className="text-sm text-sentinel-muted">
                No embedded honeypots yet. Create a project to get a decoy login page and an API
                key you can drop into any site.
              </p>
              <Link href="/dashboard/projects" className="btn-primary shrink-0 text-xs">
                Create a project
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {projects.map((p) => {
                const hot = Boolean(p.lastHitAt && now - p.lastHitAt < DAY_MS);
                return (
                  <Link
                    prefetch={false}
                    key={p.id}
                    href={`/dashboard/projects/${p.id}`}
                    className="surface-hover group relative flex gap-3 surface p-4"
                  >
                    {hot && (
                      <span
                        className="absolute right-3 top-3 h-2 w-2 rounded-full bg-sev-critical ring-2 ring-sentinel-panel"
                        aria-label="Hit in the last 24 hours"
                      />
                    )}
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sentinel-accent/12 text-sentinel-accent">
                      <Icon name="embed" className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold text-sentinel-fg group-hover:text-sentinel-accent">
                        {p.name}
                      </span>
                      <span className="mt-0.5 block truncate font-mono text-[11px] text-sentinel-faint">
                        {p.domain ?? "no domain set"}
                      </span>
                      <span className="mt-2 block break-all font-mono text-[11px] text-sentinel-muted">
                        /api/v1/trap/{p.id}
                      </span>
                      <span className="mt-3 flex items-center gap-3 text-[11px] text-sentinel-muted">
                        <span className="flex items-center gap-1.5">
                          <span className={`h-1.5 w-1.5 rounded-full ${hot ? "bg-sev-critical" : "bg-sev-healthy"}`} />
                          {(p.hits ?? 0).toLocaleString()} hits
                        </span>
                        {p.lastHitAt && (
                          <span>
                            last <TimeAgo timestamp={p.lastHitAt} />
                          </span>
                        )}
                      </span>
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
