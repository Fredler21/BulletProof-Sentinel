import { notFound } from "next/navigation";
import Link from "next/link";
import { getAlert, listNotes } from "@/lib/server/collab";
import { listEventsForIp } from "@/lib/server/events";
import { requireSessionUser } from "@/lib/server/session";
import { currentUserCanRespond } from "@/lib/server/roles";
import { adminDb } from "@/lib/firebase/admin";
import type { AlertStatus, SecurityEvent } from "@/lib/types";
import { SeverityBadge } from "@/app/dashboard/_components/SeverityBadge";
import { TimeAgo } from "@/app/dashboard/_components/TimeAgo";
import { ExplainButton } from "@/app/dashboard/_components/ExplainButton";
import { AlertWorkflow } from "@/app/dashboard/alerts/_components/AlertWorkflow";
import { NotesThread } from "@/app/dashboard/alerts/_components/NotesThread";
import { BlockIpButton } from "@/app/dashboard/alerts/_components/BlockIpButton";
import { StatusPill } from "@/app/dashboard/alerts/_components/StatusPill";

export const dynamic = "force-dynamic";

async function getEvent(id: string | null): Promise<SecurityEvent | null> {
  if (!id) return null;
  const snap = await adminDb.collection("security_events").doc(id).get();
  return (snap.data() as SecurityEvent | undefined) ?? null;
}

export default async function AlertDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<React.ReactElement> {
  await requireSessionUser();
  const { id } = await params;
  const alert = await getAlert(id);
  if (!alert) notFound();

  const [event, notes, canRespond] = await Promise.all([
    getEvent(alert.eventId),
    listNotes(id),
    currentUserCanRespond(),
  ]);
  const related = event?.ip
    ? (await listEventsForIp(event.ip, 6).catch(() => [])).filter((e) => e.id !== event.id)
    : [];
  const status: AlertStatus = alert.status ?? "open";

  return (
    <div className="space-y-6">
      <nav className="flex items-center gap-2 text-[12px] text-sentinel-muted" aria-label="Breadcrumb">
        <Link href="/dashboard/alerts" className="hover:text-sentinel-accent">
          Alerts
        </Link>
        <span aria-hidden>/</span>
        <span className="font-mono text-sentinel-body">{alert.id.slice(0, 12)}</span>
      </nav>

      <header className="surface flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <SeverityBadge severity={alert.severity} pulse />
          <h1 className="text-headline-md text-sentinel-fg">{alert.title}</h1>
          <StatusPill status={status} />
          {alert.acknowledged && <span className="badge badge-accent">Acknowledged</span>}
          {alert.assigneeUid && (
            <span className="flex items-center gap-1.5 border-l border-sentinel-border pl-3 text-[12px] text-sentinel-muted">
              <span className="grid h-5 w-5 place-items-center rounded-full bg-sentinel-panelHover font-mono text-[10px] font-semibold text-sentinel-fg">
                {(alert.assigneeName ?? "?").slice(0, 1).toUpperCase()}
              </span>
              Assigned to {alert.assigneeName ?? alert.assigneeUid.slice(0, 8)}
            </span>
          )}
        </div>
        <p className="font-mono text-[11px] text-sentinel-faint">
          <TimeAgo timestamp={alert.createdAt} /> · {alert.source}
        </p>
      </header>

      {canRespond && <AlertWorkflow alert={alert} />}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-7">
          {event ? (
            <section className="surface p-4">
              <div className="flex items-center justify-between border-b border-sentinel-border pb-3">
                <h2 className="text-title-md text-sentinel-fg">Event attributes</h2>
                <span className="font-mono text-[11px] text-sentinel-faint">{event.id}</span>
              </div>
              <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-4 md:grid-cols-2">
                <Detail label="Type" value={<span className="kv-value">{event.type}</span>} />
                <Detail label="Severity" value={<SeverityBadge severity={event.severity} />} />
                <Detail
                  label="IP address"
                  value={
                    event.ip ? (
                      <span className="flex items-center gap-3">
                        <span className="kv-value text-sentinel-accent">{event.ip}</span>
                        {canRespond && <BlockIpButton ip={event.ip} />}
                      </span>
                    ) : (
                      <span className="text-sentinel-muted">unknown</span>
                    )
                  }
                />
                <Detail
                  label="Route"
                  value={<span className="kv-value text-sev-critical">{event.route ?? "n/a"}</span>}
                />
                <Detail
                  label="User agent"
                  wide
                  value={
                    <span className="block break-all rounded border border-sentinel-border bg-sentinel-bg px-2 py-1.5 font-mono text-[12px] text-sentinel-body">
                      {event.userAgent ?? "n/a"}
                    </span>
                  }
                />
                <Detail
                  label="Timestamp"
                  value={
                    <span className="kv-value">{new Date(event.createdAt).toISOString()}</span>
                  }
                />
                {event.metadata && Object.keys(event.metadata).length > 0 && (
                  <Detail
                    label="Metadata"
                    wide
                    value={
                      <pre className="overflow-x-auto rounded border border-sentinel-border bg-sentinel-bg px-2 py-1.5 font-mono text-[11px] text-sentinel-body">
                        {JSON.stringify(event.metadata, null, 2)}
                      </pre>
                    }
                  />
                )}
              </dl>
            </section>
          ) : (
            <section className="surface p-4 text-sm text-sentinel-muted">
              The originating event is no longer stored (events expire after their retention window).
            </section>
          )}

          {event && (
            <section className="surface p-4">
              <div className="flex items-center justify-between border-b border-sentinel-border pb-3">
                <h2 className="text-title-md text-sentinel-fg">AI explanation</h2>
                <span className="font-mono text-[11px] text-sentinel-faint">
                  plain language, with recommended actions
                </span>
              </div>
              <div className="mt-4">
                <ExplainButton eventId={event.id} />
              </div>
            </section>
          )}
        </div>

        <div className="flex flex-col gap-6 lg:col-span-5">
          <NotesThread alertId={id} initialNotes={notes} canPost={canRespond} />

          {event?.ip && (
            <section className="surface p-4">
              <div className="flex items-center justify-between border-b border-sentinel-border pb-3">
                <h2 className="text-title-md text-sentinel-fg">Related events</h2>
                <span className="font-mono text-[11px] text-sentinel-accent">{event.ip}</span>
              </div>
              {related.length === 0 ? (
                <p className="mt-3 text-sm text-sentinel-muted">
                  No other recent events from this address.
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-sentinel-border">
                  {related.map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p
                          className={`truncate font-mono text-[12px] ${
                            e.severity === "high" || e.severity === "critical"
                              ? "text-sev-critical"
                              : "text-sentinel-body"
                          }`}
                        >
                          {e.route ?? e.type}
                        </p>
                        <p className="truncate font-mono text-[11px] text-sentinel-faint">{e.type}</p>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-sentinel-faint">
                        <TimeAgo timestamp={e.createdAt} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function Detail({
  label,
  value,
  wide = false,
}: {
  label: string;
  value: React.ReactNode;
  wide?: boolean;
}): React.ReactElement {
  return (
    <div className={`flex flex-col gap-1 ${wide ? "md:col-span-2" : ""}`}>
      <dt className="kv-label">{label}</dt>
      <dd className="text-sentinel-body">{value}</dd>
    </div>
  );
}
