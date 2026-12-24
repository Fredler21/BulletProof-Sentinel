import type { AlertStatus } from "@/lib/types";

const STATUS_CLASS: Record<AlertStatus, string> = {
  open: "badge-critical",
  investigating: "badge-medium",
  resolved: "badge-healthy",
};

export function StatusPill({ status }: { status: AlertStatus }): React.ReactElement {
  return <span className={`badge capitalize ${STATUS_CLASS[status]}`}>{status}</span>;
}
