import Link from "next/link";
import { Icon } from "@/app/dashboard/_components/Icon";
import { ThemeToggle } from "@/app/dashboard/_components/ThemeToggle";
import { getTheme } from "@/lib/server/theme";

// Force the auth route group out of static prerender so the Firebase client
// module is never evaluated at build-time (would crash without env vars).
export const dynamic = "force-dynamic";

export default async function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}): Promise<React.ReactElement> {
  const theme = await getTheme();
  return (
    <div className="flex min-h-screen flex-col bg-sentinel-bg">
      <div className="band hero-glow">
        <header className="mx-auto flex w-full max-w-console items-center justify-between px-4 py-4 md:px-6">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-md bg-sentinel-onBand/15 ring-1 ring-sentinel-onBand/30">
              <Icon name="shield" className="h-4 w-4" strokeWidth={2} />
            </span>
            <span className="whitespace-nowrap text-[15px] font-semibold tracking-tight"><span className="hidden sm:inline">Bulletproof </span>Sentinel</span>
          </Link>
          <ThemeToggle initialDark={theme === "dark"} variant="band" />
        </header>
        {/* Band extension behind the card */}
        <div className="h-28 md:h-36" aria-hidden="true" />
      </div>
      <div className="mx-auto -mt-28 flex w-full max-w-console flex-1 items-start justify-center px-4 pb-16 md:-mt-36 md:px-6">
        {children}
      </div>
      <p className="pb-6 text-center text-[12px] text-sentinel-faint">
        Access is limited to approved operators.
      </p>
    </div>
  );
}
