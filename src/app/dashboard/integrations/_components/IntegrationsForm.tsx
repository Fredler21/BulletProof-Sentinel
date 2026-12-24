"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { IntegrationSettings, ThreatSeverity } from "@/lib/types";
import { TimeAgo } from "@/app/dashboard/_components/TimeAgo";

async function readError(res: Response, fallback: string): Promise<string> {
  const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  return data.message ?? data.error ?? fallback;
}

interface Delivery {
  ok: boolean;
  status: number | null;
  error: string | null;
}

export function IntegrationsForm({ initial }: { initial: IntegrationSettings }): React.ReactElement {
  const router = useRouter();
  const [webhookUrl, setWebhookUrl] = useState(initial.webhookUrl ?? "");
  const [webhookEnabled, setWebhookEnabled] = useState(initial.webhookEnabled);
  const [minSeverity, setMinSeverity] = useState<ThreatSeverity>(initial.minSeverity);
  const [busy, setBusy] = useState<"save" | "test" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [delivery, setDelivery] = useState<Delivery | null>(null);

  async function save(e: FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy("save");
    try {
      const res = await fetch("/api/integrations", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ webhookUrl: webhookUrl.trim() || null, webhookEnabled, minSeverity }),
      });
      if (!res.ok) throw new Error(await readError(res, "Could not save"));
      setNotice("Saved. New alerts at or above the chosen severity will be delivered.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setBusy(null);
    }
  }

  async function test(): Promise<void> {
    setError(null);
    setNotice(null);
    setDelivery(null);
    setBusy("test");
    try {
      const res = await fetch("/api/integrations/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: webhookUrl.trim() || null }),
      });
      if (!res.ok) throw new Error(await readError(res, "Test failed"));
      const data = (await res.json()) as { delivery: Delivery };
      setDelivery(data.delivery);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Test failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <form onSubmit={save} className="surface space-y-4 p-5">
      <label className="block">
        <span className="kv-label">Webhook URL</span>
        <input
          type="url"
          inputMode="url"
          placeholder="https://hooks.slack.com/services/…"
          value={webhookUrl}
          onChange={(e) => setWebhookUrl(e.target.value)}
          className="input mt-1 font-mono text-xs"
          autoComplete="off"
          spellCheck={false}
        />
        <span className="mt-1 block text-xs text-sentinel-faint">
          Must be a public https address. Private and internal hosts are refused.
        </span>
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="kv-label">Send alerts at or above</span>
          <select
            value={minSeverity}
            onChange={(e) => setMinSeverity(e.target.value as ThreatSeverity)}
            className="input mt-1"
          >
            <option value="low">Low (everything)</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="critical">Critical only</option>
          </select>
        </label>
        <label className="flex items-end gap-3 pb-2 text-sm text-sentinel-body">
          <input
            type="checkbox"
            checked={webhookEnabled}
            onChange={(e) => setWebhookEnabled(e.target.checked)}
            className="h-4 w-4 rounded border-sentinel-borderStrong accent-sentinel-accent"
          />
          Delivery is on
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-sentinel-faint">
          {initial.updatedAt > 0 ? (
            <>
              Last saved <TimeAgo timestamp={initial.updatedAt} />
            </>
          ) : (
            "Not configured yet"
          )}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={test}
            disabled={busy !== null || !webhookUrl.trim()}
            className="btn-secondary"
          >
            {busy === "test" ? "Sending…" : "Send test"}
          </button>
          <button type="submit" disabled={busy !== null} className="btn-primary">
            {busy === "save" ? "Saving…" : "Save"}
          </button>
        </div>
      </div>

      {delivery && (
        <p
          className={`rounded-md border px-3 py-2 text-xs ${
            delivery.ok
              ? "border-sev-healthy/40 bg-sev-healthy/10 text-sev-healthy"
              : "border-sev-medium/40 bg-sev-medium/10 text-sev-medium"
          }`}
        >
          {delivery.ok
            ? `The receiver answered HTTP ${delivery.status}. Delivery works.`
            : delivery.status !== null
              ? `The receiver answered HTTP ${delivery.status}. Check the URL and the receiver's logs.`
              : `No answer: ${delivery.error ?? "request failed"}.`}
        </p>
      )}
      {notice && (
        <p className="rounded-md border border-sev-healthy/40 bg-sev-healthy/10 px-3 py-2 text-xs text-sev-healthy">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-md border border-sev-critical/40 bg-sev-critical/10 px-3 py-2 text-xs text-sev-critical">
          {error}
        </p>
      )}
    </form>
  );
}
