import type { AlertItem, SecurityEvent } from "@/lib/types";

/** The alert the Send test buttons deliver. Nothing behind it happened. */
export function sampleAlert(): { alert: AlertItem; event: SecurityEvent } {
  const now = Date.now();
  const alert: AlertItem = {
    id: "test-alert",
    title: "Test alert from Bulletproof Sentinel",
    severity: "high",
    source: "system",
    createdAt: now,
    acknowledged: false,
    eventId: "test-event",
    status: "open",
  };
  const event: SecurityEvent = {
    id: "test-event",
    type: "system",
    severity: "high",
    ip: "203.0.113.10",
    userAgent: "Sentinel integrations test",
    route: "/dashboard/integrations",
    message: "This is a test delivery. Nothing happened.",
    metadata: { test: true },
    createdAt: now,
    ownerUid: null,
  };
  return { alert, event };
}
