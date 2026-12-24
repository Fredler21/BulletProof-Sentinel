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
      <header className="flex items-center justify-between px-6 py-5">
        <Link href="/" className="inline-flex items-center gap-3">
          <span className="grid h-8 w-8 place-items-center rounded-md bg-sentinel-accent text-sentinel-onAccent">
            <Icon name="shield" className="h-4 w-4" strokeWidth={2} />
          </span>
          <span className="text-[15px] font-semibold tracking-tight text-sentinel-fg">
            Bulletproof Sentinel
          </span>
        </Link>
        <ThemeToggle initialDark={theme === "dark"} />
      </header>
      <div className="flex flex-1 items-center justify-center px-6 pb-16">{children}</div>
      <p className="pb-6 text-center text-[12px] text-sentinel-faint">
        Access is limited to approved operators.
      </p>
    </div>
  );
}
