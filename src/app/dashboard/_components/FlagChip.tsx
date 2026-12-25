import { FLAG_LABEL, FLAG_TINT } from "@/lib/flags";
import type { AttackerFlag } from "@/lib/types";

export function FlagChip({ flag }: { flag: AttackerFlag }): React.ReactElement {
  return <span className={"badge " + FLAG_TINT[flag]}>{FLAG_LABEL[flag]}</span>;
}

export function FlagChips({ flags, max = 3 }: { flags: AttackerFlag[]; max?: number }): React.ReactElement | null {
  if (flags.length === 0) return null;
  const shown = flags.slice(0, max);
  const extra = flags.length - shown.length;
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      {shown.map((f) => (
        <FlagChip key={f} flag={f} />
      ))}
      {extra > 0 && <span className="badge badge-muted">{"+" + extra}</span>}
    </span>
  );
}
