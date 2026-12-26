import type { DocumentReference } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { invalidatePrefix } from "@/lib/server/cache";
import type { AlertItem } from "@/lib/types";

const ALERTS = "alerts";

export function alertRef(id: string): DocumentReference {
  return adminDb.collection(ALERTS).doc(id);
}

/** A reference with a fresh id, for an alert written inside a transaction. */
export function newAlertRef(): DocumentReference {
  return adminDb.collection(ALERTS).doc();
}

export async function createAlert(input: Omit<AlertItem, "id">): Promise<AlertItem> {
  const doc = adminDb.collection(ALERTS).doc();
  const alert: AlertItem = { id: doc.id, ...input };
  await doc.set(alert);
  invalidatePrefix("alerts:");
  return alert;
}

