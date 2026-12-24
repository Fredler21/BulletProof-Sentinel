import { headers } from "next/headers";
import { triggerTrap } from "@/lib/server/honeypots";
import { isIpBlocked } from "@/lib/server/blocklist";
import { pickTaunt } from "@/lib/server/honeypotTaunts";
import { isSentinelOperator } from "@/lib/server/operator";
import { ipFromHeaders } from "@/lib/server/request";
import { isStealthMode } from "@/lib/server/honeypotMode";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

// The trap record every phpMyAdmin probe is counted against.
const PHPMYADMIN_TRAP_PATH = "/honeypot/phpmyadmin";

// Decoys must never carry the product name: the root layout title would
// otherwise leak it into this page.
export const metadata: Metadata = {
  title: "phpMyAdmin",
  description: "",
  robots: { index: false, follow: false },
};

export default async function HoneypotPhpMyAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ err?: string }>;
}): Promise<React.ReactElement> {
  const h = await headers();
  const ip = ipFromHeaders(h);
  const sp = await searchParams;
  if (await isIpBlocked(ip)) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 py-16 text-slate-200">
        <div className="max-w-md text-center">
          <h1 className="text-2xl font-semibold text-white">403 Forbidden</h1>
          <p className="mt-2 text-sm text-slate-400">
            Access from your network has been blocked.
          </p>
        </div>
      </main>
    );
  }

  const isOperator = await isSentinelOperator();
  if (!isOperator) {
    await triggerTrap(PHPMYADMIN_TRAP_PATH, {
      ip,
      userAgent: h.get("user-agent"),
      method: "GET",
    });
  }
  const taunt = isStealthMode() ? null : pickTaunt(ip);
  // A fixed looking token keeps the form believable; it is never checked.
  const token = "a3f9c1e7b2d84c5f9e0a1b2c3d4e5f60";
  return (
    <main className="flex min-h-screen items-start justify-center bg-[#f5f5f5] px-4 pt-20 font-sans text-[#444]">
      <div className="w-full max-w-md rounded border border-[#ddd] bg-white shadow-sm">
        <div className="border-b border-[#ddd] bg-[#f3f3f3] px-5 py-4 text-center">
          <div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-full bg-[#f89406] text-2xl font-bold text-white">
            pma
          </div>
          <h1 className="text-xl font-normal text-[#235a81]">Welcome to phpMyAdmin</h1>
        </div>
        <div className="px-6 py-5">
          {sp?.err && (
            <>
              <div className="mb-4 border border-[#c00] bg-[#ffe6e6] px-3 py-2 text-xs text-[#a00]">
                #1045 Cannot log in to the MySQL server
              </div>
              {taunt && (
                <div className="mb-4 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  {taunt}
                </div>
              )}
            </>
          )}
          <form
            className="space-y-4"
            action="/api/honeypot/phpmyadmin"
            method="post"
            autoComplete="off"
          >
            <fieldset className="rounded border border-[#ddd] p-4">
              <legend className="px-1 text-sm">Log in</legend>
              <label className="mb-3 block text-sm">
                <span className="mb-1 block">Username:</span>
                <input
                  type="text"
                  name="pma_username"
                  className="w-full rounded-sm border border-[#aaa] bg-white px-2 py-1.5 text-sm"
                />
              </label>
              <label className="mb-3 block text-sm">
                <span className="mb-1 block">Password:</span>
                <input
                  type="password"
                  name="pma_password"
                  className="w-full rounded-sm border border-[#aaa] bg-white px-2 py-1.5 text-sm"
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block">Server Choice:</span>
                <select name="server" className="w-full rounded-sm border border-[#aaa] bg-white px-2 py-1.5 text-sm">
                  <option value="1">localhost</option>
                </select>
              </label>
            </fieldset>
            <input type="hidden" name="server" value="1" />
            <input type="hidden" name="target" value="index.php" />
            <input type="hidden" name="token" value={token} />
            <div className="text-right">
              <button
                type="submit"
                className="rounded-sm border border-[#235a81] bg-[#235a81] px-4 py-1.5 text-sm text-white"
              >
                Go
              </button>
            </div>
          </form>
        </div>
        <div className="border-t border-[#ddd] bg-[#f3f3f3] px-5 py-2 text-center text-[11px] text-[#888]">
          phpMyAdmin 4.9.11
        </div>
      </div>
    </main>
  );
}
