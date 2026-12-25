import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/session";
import { getLiveSnapshot } from "@/lib/server/liveSnapshot";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Numbers for the live console. Every figure is counted from real documents
 * in the last hour and the last 24 hours; nothing is estimated. Cached for
 * five seconds so a room full of consoles costs one read pass.
 */
export async function GET(): Promise<NextResponse> {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "auth" }, { status: 401 });

  const payload = await getLiveSnapshot();
  return NextResponse.json({ ...payload, serverTime: Date.now() });
}
