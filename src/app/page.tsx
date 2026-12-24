import Link from "next/link";
import { Icon, type IconName } from "@/app/dashboard/_components/Icon";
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

const FEATURES: { icon: IconName; title: string; desc: string }[] = [
  {
    icon: "honeypots",
    title: "Decoys that look real",
    desc: "Fake admin panels, WordPress logins and leaked config files sit on the paths scanners hit first. Anyone who touches them is recorded.",
  },
  {
    icon: "tripwire",
    title: "Tripwires anywhere",
    desc: "Drop a unique link or a fake API key into a document, a repo or a mailbox. The moment someone uses it, you know.",
  },
  {
    icon: "events",
    title: "Every attempt, on one screen",
    desc: "IP, location, user agent, path and timing for each probe, ranked by severity and streamed to a live console.",
  },
  {
    icon: "scanner",
    title: "Scan your own sites",
    desc: "Check headers, cookies, TLS and exposed files on the sites you own, and get a plain fix for each finding.",
  },
  {
    icon: "investigate",
    title: "Investigate a source",
    desc: "Type an IP and see everything it touched, where it comes from and what it was after. Block it in one click.",
  },
  {
    icon: "check",
    title: "Respond as a team",
    desc: "Assign alerts, leave notes, post to your webhook, and let the AI copilot explain what the attacker was after.",
  },
];

export default async function HomePage(): Promise<React.ReactElement> {
  const theme = await getTheme();
  return (
    <main className="min-h-screen bg-sentinel-bg">
      <div className="band hero-glow">
        <header className="mx-auto flex w-full max-w-console items-center justify-between gap-3 px-4 py-4 md:px-6">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-md bg-sentinel-onBand/15 ring-1 ring-sentinel-onBand/30">
              <Icon name="shield" className="h-4 w-4" strokeWidth={2} />
            </span>
            <span className="whitespace-nowrap text-[15px] font-semibold tracking-tight"><span className="hidden sm:inline">Bulletproof </span>Sentinel</span>
          </div>
          <nav className="flex items-center gap-2">
            <ThemeToggle initialDark={theme === "dark"} compact variant="band" />
            <Link href="/login" className="btn-band">
              Sign in
            </Link>
            <Link
              href="/signup"
              className="hidden items-center rounded-md bg-sentinel-panel px-3.5 py-1.5 text-[13px] font-semibold text-sentinel-accent transition-colors hover:bg-sentinel-panelHover sm:inline-flex"
            >
              Create account
            </Link>
          </nav>
        </header>

        <section className="mx-auto w-full max-w-console px-4 pb-28 pt-10 md:px-6 md:pb-40 md:pt-16">
          <p className="text-[13px] opacity-80">Honeypot driven intrusion detection</p>
          <h1 className="mt-3 max-w-3xl text-balance text-[2.25rem] font-semibold leading-[1.1] tracking-tight sm:text-[3rem]">
            Know when someone is probing your site. Then act.
          </h1>
          <p className="mt-5 max-w-xl text-pretty text-[15px] leading-relaxed opacity-85">
            Sentinel plants realistic decoys on the paths attackers scan first, records every
            attempt with full context, and gives you one console to understand it and act on it.
            Quiet until it matters.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/signup"
              className="inline-flex items-center justify-center rounded-md bg-sentinel-panel px-5 py-2.5 text-sm font-semibold text-sentinel-accent transition-colors hover:bg-sentinel-panelHover"
            >
              Create account
            </Link>
            <Link href="/login" className="btn-band px-5 py-2.5 text-sm">
              Sign in
            </Link>
          </div>
        </section>
      </div>

      {/* The console preview floats over the bottom of the band. */}
      <section className="mx-auto -mt-20 w-full max-w-console px-4 md:-mt-28 md:px-6">
        <div className="surface mx-auto max-w-4xl overflow-hidden shadow-raised">
          <div className="card-head">
            <span className="flex items-center gap-2 text-[13px] font-medium text-sentinel-fg">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-pulse-ring rounded-full bg-sev-healthy/60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-sev-healthy" />
              </span>
              Live console
            </span>
            <span className="font-mono text-[11px] text-sentinel-faint">sample data</span>
          </div>
          <div className="dark bg-sentinel-bg text-sentinel-body">
            <ol className="divide-y divide-sentinel-border font-mono text-[12px]">
              {SAMPLE_EVENTS.map((e) => (
                <li
                  key={e.time + e.path}
                  className="grid grid-cols-[64px_72px_1fr_auto] items-center gap-3 px-4 py-2.5"
                >
                  <span className="text-sentinel-faint">{e.time}</span>
                  <span className={SEV_TEXT[e.severity]}>{e.severity}</span>
                  <span className="truncate text-sentinel-body">{e.path}</span>
                  <span className="text-sentinel-accent">{e.ip}</span>
                </li>
              ))}
            </ol>
          </div>
          <div className="card-body text-[13px] text-sentinel-muted">
            Two addresses, five probes, one credential attempt. Both sources were blocked
            automatically and the team got one alert, not five.
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-console px-4 pb-20 pt-14 md:px-6">
        <h2 className="text-headline-sm text-sentinel-fg">What you get</h2>
        <p className="mt-1 text-sm text-sentinel-muted">
          One console for decoys, tripwires, scans and the people who respond.
        </p>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="surface p-5">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-sentinel-accent/12 text-sentinel-accent">
                <Icon name={f.icon} className="h-4.5 w-4.5" />
              </span>
              <h3 className="mt-4 text-title-md text-sentinel-fg">{f.title}</h3>
              <p className="mt-2 text-[13px] leading-relaxed text-sentinel-muted">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-sentinel-border">
        <div className="mx-auto flex w-full max-w-console flex-wrap items-center justify-between gap-3 px-4 py-5 text-[12px] text-sentinel-faint md:px-6">
          <span>Bulletproof Sentinel</span>
          <span>Access is limited to approved operators.</span>
        </div>
      </footer>
    </main>
  );
}
