import { listBlockedIps } from "@/lib/server/blocklist";
import { requireSessionUser } from "@/lib/server/session";
import { currentUserCanRespond } from "@/lib/server/roles";
import { TimeAgo } from "@/app/dashboard/_components/TimeAgo";
import { BlocklistActions } from "@/app/dashboard/blocklist/_components/BlocklistActions";
import { UnblockButton } from "@/app/dashboard/blocklist/_components/UnblockButton";

export const dynamic = "force-dynamic";

export default async function BlocklistPage(): Promise<React.ReactElement> {
  await requireSessionUser();
  const [blocks, canRespond] = await Promise.all([
    listBlockedIps(),
    currentUserCanRespond(),
  ]);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-sentinel-fg">IP Blocklist</h1>
        <p className="text-sm text-sentinel-muted">
          IPs blocked from honeypot endpoints. Auto-block fires after repeated
          honeypot triggers or failed logins.
        </p>
      </div>

      {canRespond ? (
        <BlocklistActions />
      ) : (
        <p className="rounded-xl border border-sentinel-border bg-sentinel-panel px-4 py-3 text-xs text-sentinel-muted">
          Read-only: your role can view the blocklist but cannot add or remove
          blocks. Ask an administrator for responder access.
        </p>
      )}

      <div className="overflow-x-auto rounded-xl border border-sentinel-border bg-sentinel-panel">
        <table className="w-full text-left text-sm">
          <thead className="bg-sentinel-bg/40 text-xs uppercase tracking-wide text-sentinel-muted">
            <tr>
              <th className="px-4 py-3">IP</th>
              <th className="px-4 py-3">Reason</th>
              <th className="px-4 py-3">Source</th>
              <th className="px-4 py-3">Created</th>
              <th className="px-4 py-3">Expires</th>
              <th className="px-4 py-3">Hits</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-sentinel-border/60">
            {blocks.map((b) => (
              <tr key={b.ip}>
                <td className="px-4 py-2 font-mono text-xs text-sentinel-accent">
                  {b.ip}
                </td>
                <td className="px-4 py-2 text-sentinel-body">{b.reason}</td>
                <td className="px-4 py-2 font-mono text-[11px] text-sentinel-muted">
                  {b.source}
                </td>
                <td className="px-4 py-2 text-xs text-sentinel-muted">
                  <TimeAgo timestamp={b.createdAt} />
                </td>
                <td className="px-4 py-2 text-xs text-sentinel-muted">
                  {b.expiresAt
                    ? new Date(b.expiresAt).toLocaleString()
                    : "permanent"}
                </td>
                <td className="px-4 py-2 text-xs text-sentinel-body">{b.hits}</td>
                <td className="px-4 py-2 text-right">
                  {canRespond ? (
                    <UnblockButton ip={b.ip} />
                  ) : (
                    <span className="text-[11px] text-sentinel-muted">—</span>
                  )}
                </td>
              </tr>
            ))}
            {blocks.length === 0 && (
              <tr>
                <td
                  colSpan={7}
                  className="px-4 py-6 text-center text-sm text-sentinel-muted"
                >
                  No IPs are currently blocked.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
