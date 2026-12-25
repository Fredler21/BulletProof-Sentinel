import { adminDb } from "@/lib/firebase/admin";
import { invalidatePrefix } from "@/lib/server/cache";
import type { AlertItem } from "@/lib/types";

const ALERTS = "alerts";

export async function createAlert(input: Omit<AlertItem, "id">): Promise<AlertItem> {
  const doc = adminDb.collection(ALERTS).doc();
  const alert: AlertItem = { id: doc.id, ...input };
  await doc.set(alert);
  invalidatePrefix("alerts:");
  return alert;
}

export async function patchAlert(
  id: string,
  patch: Partial<Pick<AlertItem, "title" | "severity" | "status">>,
): Promise<AlertItem | null> {
  const ref = adminDb.collection(ALERTS).doc(id);
  const existing = await ref.get();
  if (!existing.exists) return null;
  await ref.update(patch);
  const fresh = await ref.get();
  invalidatePrefix("alerts:");
  return fresh.data() as AlertItem;
}
