"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { Asset } from "@/lib/types";
import { SeverityBadge } from "@/app/dashboard/_components/SeverityBadge";
import { TimeAgo } from "@/app/dashboard/_components/TimeAgo";

async function readError(res: Response, fallback: string): Promise<string> {
  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    message?: string;
  };
  return data.message ?? data.error ?? fallback;
}

export function ScannerActions({
  assets,
}: {
  assets: Asset[];
}): React.ReactElement {
  const router = useRouter();
  const [name, setName] = useState<string>("");
  const [url, setUrl] = useState<string>("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [openHelp, setOpenHelp] = useState<string | null>(null);

  async function addAsset(e: FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy("add");
    try {
      const res = await fetch("/api/assets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, url }),
      });
      if (!res.ok) throw new Error(await readError(res, "Failed to add asset"));
      setName("");
      setUrl("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add asset");
    } finally {
      setBusy(null);
    }
  }

  async function scan(assetId: string): Promise<void> {
    setError(null);
    setNotice(null);
    setBusy(`scan:${assetId}`);
    try {
      const res = await fetch("/api/scans", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ assetId }),
      });
      if (!res.ok) throw new Error(await readError(res, "Scan failed"));
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scan failed");
    } finally {
      setBusy(null);
    }
  }

  async function verify(assetId: string): Promise<void> {
    setError(null);
    setNotice(null);
    setBusy(`verify:${assetId}`);
    try {
      const res = await fetch(`/api/assets/${assetId}/verify`, { method: "POST" });
      if (!res.ok) throw new Error(await readError(res, "Verification failed"));
      const data = (await res.json()) as { via?: string };
      setNotice(`Ownership verified via ${data.via === "dns" ? "DNS record" : "well-known file"}.`);
      setOpenHelp(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed");
    } finally {
      setBusy(null);
    }
  }

  async function remove(assetId: string): Promise<void> {
    setBusy(`del:${assetId}`);
    try {
      await fetch(`/api/assets/${assetId}`, { method: "DELETE" });
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={addAsset}
        className="surface grid grid-cols-1 gap-3 p-5 md:grid-cols-[1fr_2fr_auto]"
      >
        <input
          type="text"
          placeholder="Display name (optional)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="input"
        />
        <input
          type="text"
          required
          placeholder="https://example.com"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          className="input"
        />
        <button type="submit" disabled={busy === "add"} className="btn-primary">
          {busy === "add" ? "Adding…" : "Add asset"}
        </button>
        <p className="text-xs text-sentinel-faint md:col-span-3">
          Only public hosts can be added. Verify ownership to unlock the
          sensitive-path probes (.env, .git, wp-admin, phpinfo, server-status).
        </p>
        {error && (
          <p
            role="alert"
            className="md:col-span-3 rounded-md border border-sev-critical/40 bg-sev-critical/10 px-3 py-2 text-xs text-sev-critical"
          >
            {error}
          </p>
        )}
        {notice && (
          <p className="md:col-span-3 rounded-md border border-sev-healthy/40 bg-sev-healthy/10 px-3 py-2 text-xs text-sev-healthy">
            {notice}
          </p>
        )}
      </form>

      <div className="grid gap-3 md:grid-cols-2">
        {assets.map((a) => (
          <div key={a.id} className="surface p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="truncate text-sm font-semibold text-sentinel-fg">{a.name}</p>
                  {a.verified ? (
                    <span className="badge badge-healthy">Verified</span>
                  ) : (
                    <span className="badge badge-muted">Unverified</span>
                  )}
                </div>
                <p className="mt-0.5 truncate font-mono text-xs text-sentinel-accent">
                  {a.url}
                </p>
              </div>
              <button
                onClick={() => remove(a.id)}
                disabled={busy === `del:${a.id}`}
                className="btn-ghost text-[11px]"
                title="Remove asset"
              >
                {busy === `del:${a.id}` ? "…" : "Remove"}
              </button>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-sentinel-muted">
                {a.lastScanAt ? (
                  <span>
                    Last scan: <TimeAgo timestamp={a.lastScanAt} /> · score{" "}
                    <span className="font-mono text-sentinel-body">{a.lastScore ?? 0}</span>
                  </span>
                ) : (
                  "Never scanned"
                )}
              </div>
              <div className="flex items-center gap-2">
                {a.lastSeverity && <SeverityBadge severity={a.lastSeverity} />}
                {!a.verified && (
                  <button
                    onClick={() => setOpenHelp(openHelp === a.id ? null : a.id)}
                    className="btn-secondary text-xs"
                  >
                    Verify
                  </button>
                )}
                <button
                  onClick={() => scan(a.id)}
                  disabled={busy === `scan:${a.id}`}
                  className="btn-primary text-xs"
                >
                  {busy === `scan:${a.id}` ? "Scanning…" : "Run scan"}
                </button>
              </div>
            </div>
            {openHelp === a.id && !a.verified && a.verificationToken && (
              <div className="mt-3 space-y-2 rounded-md border border-sentinel-border bg-sentinel-bg p-3 text-xs text-sentinel-muted">
                <p className="text-sentinel-body">Prove you control {a.hostname}:</p>
                <p>
                  1. Add a DNS TXT record on{" "}
                  <code className="font-mono text-sentinel-accent">_sentinel.{a.hostname}</code>{" "}
                  with this value, or
                </p>
                <p>
                  2. Serve it as the content of{" "}
                  <code className="font-mono text-sentinel-accent">
                    /.well-known/sentinel-verify.txt
                  </code>
                </p>
                <pre className="overflow-x-auto rounded border border-sentinel-border bg-sentinel-panel px-3 py-2 font-mono text-[11px] text-sentinel-fg">
                  {a.verificationToken}
                </pre>
                <button
                  onClick={() => verify(a.id)}
                  disabled={busy === `verify:${a.id}`}
                  className="btn-primary text-xs"
                >
                  {busy === `verify:${a.id}` ? "Checking…" : "Check now"}
                </button>
              </div>
            )}
          </div>
        ))}
        {assets.length === 0 && (
          <div className="md:col-span-2 rounded-lg border border-dashed border-sentinel-border bg-sentinel-panel/40 p-6 text-center text-sm text-sentinel-muted">
            No assets yet. Add a URL above to start scanning.
          </div>
        )}
      </div>
    </div>
  );
}
