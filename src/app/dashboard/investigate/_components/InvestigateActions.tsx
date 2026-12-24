"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

async function readError(res: Response, fallback: string): Promise<string> {
  const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  return data.message ?? data.error ?? fallback;
}

export function InvestigateActions({
  ip,
  blocked,
  canRespond,
}: {
  ip: string;
  blocked: boolean;
  canRespond: boolean;
}): React.ReactElement | null {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!canRespond) return null;

  async function block(ttlHours: number | null): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/blocklist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ip, reason: "Blocked from the IP investigator", ttlHours }),
      });
      if (!res.ok) throw new Error(await readError(res, "Could not block this address"));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not block this address");
    } finally {
      setBusy(false);
    }
  }

  async function unblock(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/blocklist/${encodeURIComponent(ip)}`, { method: "DELETE" });
      if (!res.ok) throw new Error(await readError(res, "Could not unblock this address"));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unblock this address");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {blocked ? (
        <button type="button" onClick={unblock} disabled={busy} className="btn-secondary text-xs">
          {busy ? "Working…" : "Unblock"}
        </button>
      ) : (
        <>
          <button type="button" onClick={() => block(24)} disabled={busy} className="btn-danger text-xs">
            {busy ? "Working…" : "Block for 24h"}
          </button>
          <button type="button" onClick={() => block(null)} disabled={busy} className="btn-ghost text-xs">
            Block permanently
          </button>
        </>
      )}
      {error && (
        <span role="alert" className="text-xs text-sev-critical">
          {error}
        </span>
      )}
    </div>
  );
}
