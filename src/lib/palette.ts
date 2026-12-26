import { isIp } from "@/lib/ip";
import type { NavGroup } from "@/app/dashboard/_nav";
import type { AlertItem } from "@/lib/types";

export interface Command {
  id: string;
  label: string;
  hint?: string;
  href: string;
  group: "Pages" | "Actions" | "Alerts";
}

export function pageCommands(groups: NavGroup[]): Command[] {
  return groups.flatMap((g) =>
    g.items.map((i) => ({ id: "page:" + i.href, label: i.label, href: i.href, group: "Pages" as const })),
  );
}

export function ipCommands(query: string, canBlock: boolean): Command[] {
  const ip = query.trim();
  if (!isIp(ip)) return [];
  const out: Command[] = [
    {
      id: "action:investigate",
      label: "Investigate " + ip,
      href: "/dashboard/investigate?ip=" + encodeURIComponent(ip),
      group: "Actions",
    },
  ];
  if (canBlock) {
    out.push({
      id: "action:block",
      label: "Block " + ip,
      href: "/dashboard/blocklist?ip=" + encodeURIComponent(ip),
      group: "Actions",
    });
  }
  return out;
}

export function alertCommands(alerts: AlertItem[]): Command[] {
  return alerts.map((a) => ({
    id: "alert:" + a.id,
    label: a.title,
    hint: a.severity,
    href: "/dashboard/alerts/" + a.id,
    group: "Alerts" as const,
  }));
}

/** 0 when the query is not a subsequence of the label, otherwise higher is better. */
export function fuzzyScore(query: string, label: string): number {
  const q = query.toLowerCase();
  const l = label.toLowerCase();
  if (q.length === 0) return 0;
  let score = 0;
  let li = 0;
  let prev = -2;
  for (let qi = 0; qi < q.length; qi++) {
    const idx = l.indexOf(q[qi], li);
    if (idx === -1) return 0;
    score += 1;
    if (idx === prev + 1) score += 3;
    if (idx === 0 || l[idx - 1] === " ") score += 2;
    prev = idx;
    li = idx + 1;
  }
  return score;
}

export function matchCommands(query: string, commands: Command[], limit = 12): Command[] {
  const q = query.trim();
  if (q === "") return commands.filter((c) => c.group === "Pages");
  return commands
    .map((c) => ({ c, s: fuzzyScore(q, c.label) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.c.label.localeCompare(b.c.label))
    .slice(0, limit)
    .map((x) => x.c);
}
