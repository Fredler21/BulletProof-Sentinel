"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { Tripwire, TripwireKind } from "@/lib/types";
import { Icon } from "@/app/dashboard/_components/Icon";
import { TimeAgo } from "@/app/dashboard/_components/TimeAgo";

const KIND_LABEL: Record<TripwireKind, string> = {
  url: "Web link",
  "api-key": "API key",
};

const KIND_HINT: Record<TripwireKind, string> = {
  url: "A unique link. Put it in a document, a bookmark or a password manager entry.",
  "api-key": "A fake Sentinel embed key. Leave it in a config file or a repository.",
};

interface Created {
  tripwire: Tripwire;
  token: string;
  url: string | null;
}

async function readError(res: Response, fallback: string): Promise<string> {
  const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  return data.message ?? data.error ?? fallback;
}

export function TripwireManager({
  tripwires,
  canRespond,
}: {
  tripwires: Tripwire[];
  canRespond: boolean;
}): React.ReactElement {
  const router = useRouter();
  const [kind, setKind] = useState<TripwireKind>("url");
  const [label, setLabel] = useState("");
  const [memo, setMemo] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [copied, setCopied] = useState(false);

  async function create(e: FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    setError(null);
    setBusy("create");
    try {
      const res = await fetch("/api/tripwires", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, label, memo }),
      });
      if (!res.ok) throw new Error(await readError(res, "Could not create the tripwire"));
      const data = (await res.json()) as Created;
      setCreated(data);
      setCopied(false);
      setLabel("");
      setMemo("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the tripwire");
    } finally {
      setBusy(null);
    }
  }

  async function remove(id: string): Promise<void> {
    setError(null);
    setBusy(`del:${id}`);
    try {
      const res = await fetch(`/api/tripwires/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(await readError(res, "Could not delete the tripwire"));
      if (created?.tripwire.id === id) setCreated(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the tripwire");
    } finally {
      setBusy(null);
    }
  }

  async function copy(value: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  const secret = created ? (created.url ?? created.token) : null;

  return (
    <div className="space-y-6">
      {canRespond ? (
        <form onSubmit={create} className="surface space-y-4 p-5">
          <div className="grid gap-3 md:grid-cols-[180px_1fr]">
            <label className="block">
              <span className="kv-label">Type</span>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as TripwireKind)}
                className="input mt-1"
              >
                <option value="url">Web link</option>
                <option value="api-key">API key</option>
              </select>
            </label>
            <label className="block">
              <span className="kv-label">Label</span>
              <input
                required
                maxLength={80}
                placeholder="Where you planted it, for example: finance backup 2026"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="input mt-1"
              />
            </label>
          </div>
          <label className="block">
            <span className="kv-label">Memo (optional)</span>
            <input
              maxLength={300}
              placeholder="Who to call and what it means when this fires"
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              className="input mt-1"
            />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-sentinel-faint">{KIND_HINT[kind]}</p>
            <button type="submit" disabled={busy === "create"} className="btn-primary">
              {busy === "create" ? "Creating…" : "Create tripwire"}
            </button>
          </div>
          {error && (
            <p role="alert" className="rounded-md border border-sev-critical/40 bg-sev-critical/10 px-3 py-2 text-xs text-sev-critical">
              {error}
            </p>
          )}
        </form>
      ) : (
        <p className="surface px-4 py-3 text-xs text-sentinel-muted">
          Read-only: your role can see tripwires but cannot plant or remove them.
          Ask an administrator for responder access.
        </p>
      )}

      {created && secret && (
        <div className="rounded-lg border border-sev-healthy/40 bg-sev-healthy/5 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-sentinel-fg">
                {KIND_LABEL[created.tripwire.kind]} ready: {created.tripwire.label}
              </p>
              <p className="mt-1 text-xs text-sentinel-muted">
                Copy it now. For safety the value is stored hashed, so it cannot be shown again.
              </p>
            </div>
            <button
              type="button"
              onClick={() => copy(secret)}
              className="btn-secondary text-xs"
            >
              <Icon name="copy" className="h-3.5 w-3.5" />
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <pre className="mt-3 overflow-x-auto rounded border border-sentinel-border bg-sentinel-panel px-3 py-2 font-mono text-[12px] text-sentinel-fg">
            {secret}
          </pre>
        </div>
      )}

      <section className="surface overflow-hidden">
        <header className="flex items-center justify-between border-b border-sentinel-border px-5 py-3">
          <h2 className="text-sm font-medium text-sentinel-fg">Planted tripwires</h2>
          <span className="text-xs text-sentinel-faint">{tripwires.length} total</span>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-sentinel-muted">
              <tr>
                <th className="px-5 py-3">Label</th>
                <th className="px-5 py-3">Type</th>
                <th className="px-5 py-3">Token</th>
                <th className="px-5 py-3">Hits</th>
                <th className="px-5 py-3">Last hit</th>
                <th className="px-5 py-3">Planted</th>
                <th className="px-5 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sentinel-border/60">
              {tripwires.map((t) => (
                <tr key={t.id} className={t.hits > 0 ? "bg-sev-high/5" : ""}>
                  <td className="px-5 py-2">
                    <p className="font-medium text-sentinel-fg">{t.label}</p>
                    {t.memo && <p className="text-xs text-sentinel-faint">{t.memo}</p>}
                  </td>
                  <td className="px-5 py-2 text-xs text-sentinel-body">{KIND_LABEL[t.kind]}</td>
                  <td className="px-5 py-2 font-mono text-xs text-sentinel-muted">
                    {t.tokenPrefix}…
                  </td>
                  <td className="px-5 py-2">
                    <span className={`badge ${t.hits > 0 ? "badge-high" : "badge-muted"}`}>{t.hits}</span>
                  </td>
                  <td className="px-5 py-2 text-xs text-sentinel-muted">
                    {t.lastHitAt ? <TimeAgo timestamp={t.lastHitAt} /> : "never"}
                  </td>
                  <td className="px-5 py-2 text-xs text-sentinel-muted">
                    <TimeAgo timestamp={t.createdAt} />
                  </td>
                  <td className="px-5 py-2 text-right">
                    {canRespond && (
                      <button
                        type="button"
                        onClick={() => remove(t.id)}
                        disabled={busy === `del:${t.id}`}
                        className="btn-ghost text-[11px]"
                        title="Remove tripwire"
                      >
                        <Icon name="trash" className="h-3.5 w-3.5" />
                        {busy === `del:${t.id}` ? "…" : "Remove"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {tripwires.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-6 text-center text-sm text-sentinel-muted">
                    No tripwires yet. Create one above and plant it somewhere an intruder would look.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
