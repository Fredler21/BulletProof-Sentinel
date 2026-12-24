"use client";

import { useState, type FormEvent } from "react";
import type { QuickCheckResult } from "@/lib/types";
import { SeverityBadge } from "@/app/dashboard/_components/SeverityBadge";

async function readError(res: Response, fallback: string): Promise<string> {
  const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  return data.message ?? data.error ?? fallback;
}

export function QuickCheck(): React.ReactElement {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<QuickCheckResult | null>(null);

  async function run(e: FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/scans/quick", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url }),
      });
      if (!res.ok) throw new Error(await readError(res, "Check failed"));
      const data = (await res.json()) as { check: QuickCheckResult };
      setResult(data.check);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Check failed");
      setResult(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="surface p-5">
      <form onSubmit={run} className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-sm font-medium text-sentinel-fg">Quick check</h2>
            <p className="text-xs text-sentinel-muted">
              Passive look at any public URL: headers, cookies, CORS, version leaks and the TLS
              certificate. Nothing is saved and no sensitive paths are probed.
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            required
            placeholder="https://example.com"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            className="input"
            autoComplete="off"
            spellCheck={false}
          />
          <button type="submit" disabled={busy} className="btn-secondary shrink-0">
            {busy ? "Checking…" : "Check now"}
          </button>
        </div>
        {error && (
          <p role="alert" className="rounded-md border border-sev-critical/40 bg-sev-critical/10 px-3 py-2 text-xs text-sev-critical">
            {error}
          </p>
        )}
      </form>

      {result && (
        <div className="mt-5 space-y-3 border-t border-sentinel-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-mono text-xs text-sentinel-accent">{result.url}</p>
              <p className="mt-1 text-xs text-sentinel-muted">
                HTTP {result.statusCode ?? "n/a"} · {result.durationMs}ms
                {result.serverHeader ? ` · server: ${result.serverHeader}` : ""}
                {result.poweredByHeader ? ` · powered by: ${result.poweredByHeader}` : ""}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <SeverityBadge severity={result.severity} />
              <p className="text-2xl font-semibold text-sentinel-fg">
                {result.score}
                <span className="ml-1 text-xs font-normal text-sentinel-muted">/ 100 risk</span>
              </p>
            </div>
          </div>

          {result.findings.length === 0 ? (
            <p className="rounded-md border border-sev-healthy/40 bg-sev-healthy/10 px-3 py-2 text-xs text-sev-healthy">
              Nothing to report from the passive checks. Add it as an asset and verify it to probe
              for exposed files too.
            </p>
          ) : (
            <ul className="space-y-2">
              {result.findings.map((f) => (
                <li key={f.id} className="rounded-md border border-sentinel-border bg-sentinel-bg p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <SeverityBadge severity={f.severity} />
                      <span className="badge badge-muted uppercase">{f.category}</span>
                    </div>
                    <span className="text-xs text-sentinel-muted">+{f.score} score</span>
                  </div>
                  <p className="mt-2 text-sm font-semibold text-sentinel-fg">{f.title}</p>
                  <p className="mt-1 text-xs text-sentinel-muted">{f.detail}</p>
                  <p className="mt-2 text-xs text-sentinel-body">
                    <span className="text-sentinel-accent">Fix:</span> {f.recommendation}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
