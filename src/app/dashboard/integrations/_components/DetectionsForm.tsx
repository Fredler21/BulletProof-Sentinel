"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { LIMITS } from "@/lib/detectionLimits";
import type { DetectionSettings } from "@/lib/types";
import { TimeAgo } from "@/app/dashboard/_components/TimeAgo";

async function readError(res: Response, fallback: string): Promise<string> {
  const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  return data.message ?? data.error ?? fallback;
}

type AutoBlockChoice = "env" | "on" | "off";

function toChoice(v: boolean | null): AutoBlockChoice {
  return v === null ? "env" : v ? "on" : "off";
}

function fromChoice(c: AutoBlockChoice): boolean | null {
  return c === "env" ? null : c === "on";
}

export function DetectionsForm({
  initial,
  floodPerMinute,
}: {
  initial: DetectionSettings;
  floodPerMinute: number;
}): React.ReactElement {
  const router = useRouter();
  const [threshold, setThreshold] = useState(String(initial.bruteForceThreshold));
  const [windowMin, setWindowMin] = useState(String(initial.bruteForceWindowMin));
  const [dedupe, setDedupe] = useState(String(initial.alertDedupeHours));
  const [autoBlock, setAutoBlock] = useState<AutoBlockChoice>(toChoice(initial.autoBlockEnabled));
  const [autoThreshold, setAutoThreshold] = useState(String(initial.autoBlockThreshold));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function save(e: FormEvent<HTMLFormElement>): Promise<void> {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch("/api/detections", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          bruteForceThreshold: Number(threshold),
          bruteForceWindowMin: Number(windowMin),
          alertDedupeHours: Number(dedupe),
          autoBlockEnabled: fromChoice(autoBlock),
          autoBlockThreshold: Number(autoThreshold),
        }),
      });
      if (!res.ok) throw new Error(await readError(res, "Could not save"));
      setNotice("Saved. The new thresholds apply within a minute.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="surface space-y-4 p-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="kv-label">Brute force attempts</span>
          <input
            type="number"
            inputMode="numeric"
            min={LIMITS.bruteForceThreshold.min}
            max={LIMITS.bruteForceThreshold.max}
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
            className="input mt-1"
          />
          <span className="mt-1 block text-xs text-sentinel-faint">
            Failed sign ins from one address that raise a flag.
          </span>
        </label>
        <label className="block">
          <span className="kv-label">Window (minutes)</span>
          <input
            type="number"
            inputMode="numeric"
            min={LIMITS.bruteForceWindowMin.min}
            max={LIMITS.bruteForceWindowMin.max}
            value={windowMin}
            onChange={(e) => setWindowMin(e.target.value)}
            className="input mt-1"
          />
        </label>
        <label className="block">
          <span className="kv-label">Alert dedupe (hours)</span>
          <input
            type="number"
            inputMode="numeric"
            min={LIMITS.alertDedupeHours.min}
            max={LIMITS.alertDedupeHours.max}
            value={dedupe}
            onChange={(e) => setDedupe(e.target.value)}
            className="input mt-1"
          />
          <span className="mt-1 block text-xs text-sentinel-faint">
            One alert per address per flag in this time.
          </span>
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="kv-label">Auto block</span>
          <select
            value={autoBlock}
            onChange={(e) => setAutoBlock(e.target.value as AutoBlockChoice)}
            className="input mt-1"
          >
            <option value="env">Use environment</option>
            <option value="on">On</option>
            <option value="off">Off</option>
          </select>
        </label>
        <label className="block">
          <span className="kv-label">Auto block threshold</span>
          <input
            type="number"
            inputMode="numeric"
            min={LIMITS.autoBlockThreshold.min}
            max={LIMITS.autoBlockThreshold.max}
            value={autoThreshold}
            onChange={(e) => setAutoThreshold(e.target.value)}
            className="input mt-1"
          />
        </label>
      </div>

      <div>
        <span className="kv-label">Flood line</span>
        <p className="mt-1 text-sm text-sentinel-fg">{floodPerMinute} requests per minute from one address</p>
        <p className="mt-1 text-xs text-sentinel-faint">
          Set FLOOD_PER_IP_PER_MIN in the environment; the edge middleware cannot read settings.
        </p>
        <p className="mt-1 text-xs text-sentinel-faint">
          Site wide floods that stay under the per address line are not detected yet.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-sentinel-faint">
          {initial.updatedAt > 0 ? (
            <>
              Last saved <TimeAgo timestamp={initial.updatedAt} />
            </>
          ) : (
            "Using the defaults"
          )}
        </p>
        <button type="submit" disabled={busy} className="btn-primary">
          {busy ? "Saving…" : "Save"}
        </button>
      </div>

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
