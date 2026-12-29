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

export function EmailForm({
  initial,
  keyPresent,
}: {
  initial: IntegrationSettings;
  keyPresent: boolean;
}): React.ReactElement {
  const router = useRouter();
  const [recipients, setRecipients] = useState(initial.emailRecipients.join("\n"));
  const [emailEnabled, setEmailEnabled] = useState(initial.emailEnabled);
  const [minSeverity, setMinSeverity] = useState<ThreatSeverity>(initial.emailMinSeverity);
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
      const res = await fetch("/api/integrations/email", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ emailRecipients: recipients, emailEnabled, emailMinSeverity: minSeverity }),
      });
      if (!res.ok) throw new Error(await readError(res, "Could not save"));
      setNotice(
        emailEnabled
          ? "Saved. Every new alert at or above the chosen severity will be emailed."
          : "Saved. Email stays off until you turn it on.",
      );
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
      const res = await fetch("/api/integrations/email/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ emailRecipients: recipients }),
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
        <span className="kv-label">Recipients</span>
        <textarea
          rows={2}
          placeholder={"you@example.com\noncall@example.com"}
          value={recipients}
          onChange={(e) => setRecipients(e.target.value)}
          className="input mt-1 font-mono text-xs"
          autoComplete="off"
          spellCheck={false}
        />
        <span className="mt-1 block text-xs text-sentinel-faint">
          Up to five addresses, one per line or comma separated.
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
            <option value="low">Low (every alert)</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="critical">Critical only</option>
          </select>
        </label>
        <label className="flex items-end gap-3 pb-2 text-sm text-sentinel-body">
          <input
            type="checkbox"
            checked={emailEnabled}
            onChange={(e) => setEmailEnabled(e.target.checked)}
            className="h-4 w-4 rounded border-sentinel-borderStrong accent-sentinel-accent"
          />
          Email is on
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-sentinel-faint">
          {!keyPresent
            ? "RESEND_API_KEY is not set on the server, so nothing is sent yet."
            : initial.updatedAt > 0
              ? (
                <>
                  Last saved <TimeAgo timestamp={initial.updatedAt} />
                </>
              )
              : "Not configured yet"}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={test}
            disabled={busy !== null || !recipients.trim() || !keyPresent}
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
            ? "Resend accepted the test. Check the inbox, and the spam folder the first time."
            : delivery.status !== null
              ? `Resend answered HTTP ${delivery.status}${delivery.error ? `: ${delivery.error}` : ""}. Check the key and the sender domain.`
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
