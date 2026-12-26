"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";

export function BlocklistActions(): React.ReactElement {
  const router = useRouter();
  const searchParams = useSearchParams();
  const ipParam = searchParams.get("ip");
  const [ip, setIp] = useState<string>(ipParam ?? "");
  // The palette's Block command can land here again with a new address while
  // the page stays mounted, so follow the query string, not only the first one.
  useEffect(() => {
    if (ipParam !== null) setIp(ipParam);
  }, [ipParam]);
  const [reason, setReason] = useState<string>("");
  const [ttlHours, setTtlHours] = useState<string>("24");
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/blocklist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ip: ip.trim(),
          reason: reason.trim(),
          ttlHours: ttlHours === "" ? null : Number(ttlHours),
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Failed to block");
      }
      setIp("");
      setReason("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="grid grid-cols-1 gap-3 surface p-4 md:grid-cols-[1fr_2fr_auto_auto]"
    >
      <input
        required
        placeholder="IP (e.g. 203.0.113.5)"
        value={ip}
        onChange={(e) => setIp(e.target.value)}
        className="rounded-md border border-sentinel-border bg-sentinel-bg px-3 py-2 text-sm text-sentinel-fg outline-none focus:border-sentinel-accent"
      />
      <input
        placeholder="Reason (optional)"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        className="rounded-md border border-sentinel-border bg-sentinel-bg px-3 py-2 text-sm text-sentinel-fg outline-none focus:border-sentinel-accent"
      />
      <select
        value={ttlHours}
        onChange={(e) => setTtlHours(e.target.value)}
        className="rounded-md border border-sentinel-border bg-sentinel-bg px-2 py-2 text-xs text-sentinel-fg"
      >
        <option value="1">1h</option>
        <option value="24">24h</option>
        <option value="168">7d</option>
        <option value="720">30d</option>
        <option value="">Permanent</option>
      </select>
      <button
        type="submit"
        disabled={busy}
        className="rounded-md bg-sentinel-danger px-4 py-2 text-sm font-medium text-sentinel-fg hover:bg-sev-critical disabled:opacity-60"
      >
        {busy ? "Blocking…" : "Block IP"}
      </button>
      {error && (
        <p className="md:col-span-4 rounded-md border border-sentinel-danger/40 bg-sentinel-danger/10 px-3 py-2 text-xs text-sentinel-danger">
          {error}
        </p>
      )}
    </form>
  );
}
