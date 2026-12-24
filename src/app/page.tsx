import Link from "next/link";
import { Icon } from "@/app/dashboard/_components/Icon";
import { ThemeToggle } from "@/app/dashboard/_components/ThemeToggle";
import { getTheme } from "@/lib/server/theme";

const SAMPLE_EVENTS: {
  time: string;
  severity: "critical" | "high" | "medium" | "low";
  path: string;
  ip: string;
}[] = [
  { time: "14:22:08", severity: "high", path: "POST /wp-login.php", ip: "198.51.100.7" },
  { time: "14:21:45", severity: "medium", path: "GET  /.env", ip: "198.51.100.7" },
  { time: "14:20:12", severity: "medium", path: "GET  /actuator/env", ip: "203.0.113.41" },
  { time: "14:18:55", severity: "critical", path: "POST /admin  admin:admin123", ip: "203.0.113.41" },
  { time: "14:18:30", severity: "low", path: "GET  /.git/config", ip: "192.0.2.19" },
];

const SEV_TEXT = {
  critical: "text-sev-critical",
  high: "text-sev-high",
  medium: "text-sev-medium",
  low: "text-sev-low",
};

const FEATURES: { title: string; desc: string }[] = [
  {
    title: "Decoys that look real",
    desc: "Fake admin panels, WordPress logins and leaked config files sit on the paths scanners hit first. Anyone who touches them is recorded.",
  },
  {
    title: "Every attempt, on one screen",
    desc: "IP, location, user agent, path and timing for each probe, ranked by severity and streamed to a live console.",
  },
  {
    title: "Respond in one click",
    desc: "Block the source, assign the alert, leave notes for the team, and let the AI copilot explain what the attacker was after.",
  },
];

export default async function HomePage(): Promise<React.ReactElement> {
  const theme = await getTheme();
  return (
    <main className="min-h-screen bg-sentinel-bg">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-3">
          <span className="grid h-8 w-8 place-items-center rounded-md bg-sentinel-accent text-sentinel-onAccent">
            <Icon name="shield" className="h-4 w-4" strokeWidth={2} />
          </span>
          <span className="text-[15px] font-semibold tracking-tight text-sentinel-fg">
            Bulletproof Sentinel
          </span>
        </div>
        <nav className="flex items-center gap-2">
          <ThemeToggle initialDark={theme === "dark"} compact />
          <Link href="/login" className="btn-ghost">
            Sign in
          </Link>
          <Link href="/signup" className="btn-primary">
            Create account
          </Link>
        </nav>
      </header>

      <section className="mx-auto grid w-full max-w-6xl gap-10 px-6 pb-16 pt-12 md:grid-cols-2 md:items-center md:pt-20">
        <div>
          <p className="text-[13px] text-sentinel-muted">Honeypot driven intrusion detection</p>
          <h1 className="mt-3 text-balance text-[2.25rem] font-semibold leading-[1.1] tracking-tight text-sentinel-fg sm:text-[2.75rem]">
            See who is probing your site, and what they tried.
          </h1>
          <p className="mt-5 max-w-lg text-pretty text-[15px] leading-relaxed text-sentinel-muted">
            Sentinel plants realistic decoys on the paths attackers scan first,
            records every attempt with full context, and gives you one console to
            understand it and act on it.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link href="/signup" className="btn-primary px-5 py-2.5">
              Create account
            </Link>
            <Link href="/login" className="btn-secondary px-5 py-2.5">
              Sign in
            </Link>
          </div>
        </div>

        <div className="dark surface overflow-hidden text-sentinel-body">
          <div className="flex items-center justify-between border-b border-sentinel-border px-4 py-2.5">
            <span className="flex items-center gap-2 text-[12px] text-sentinel-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-sev-healthy" />
              Live console
            </span>
            <span className="font-mono text-[11px] text-sentinel-faint">sample data</span>
          </div>
          <ol className="divide-y divide-sentinel-border font-mono text-[12px]">
            {SAMPLE_EVENTS.map((e) => (
              <li key={e.time + e.path} className="grid grid-cols-[64px_72px_1fr_auto] items-center gap-3 px-4 py-2.5">
                <span className="text-sentinel-faint">{e.time}</span>
                <span className={`uppercase ${SEV_TEXT[e.severity]}`}>{e.severity}</span>
                <span className="truncate text-sentinel-body">{e.path}</span>
                <span className="text-sentinel-accent">{e.ip}</span>
              </li>
            ))}
          </ol>
          <div className="border-t border-sentinel-border px-4 py-2.5 text-[12px] text-sentinel-muted">
            Two addresses, five probes, one credential attempt. Both sources were blocked automatically.
          </div>
        </div>
      </section>

      <section className="mx-auto grid w-full max-w-6xl gap-4 px-6 pb-24 sm:grid-cols-3">
        {FEATURES.map((f) => (
          <div key={f.title} className="surface p-5">
            <h2 className="text-title-md text-sentinel-fg">{f.title}</h2>
            <p className="mt-2 text-[13px] leading-relaxed text-sentinel-muted">{f.desc}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
