import type { NextRequest } from "next/server";
import { PHPMYADMIN_LOGIN, decoyCredentialPost } from "@/lib/server/decoyLogins";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Kept for older links and embedded forms; the decoy page accepts the same post on its public path. */
export function POST(req: NextRequest): Promise<Response> {
  return decoyCredentialPost(req, PHPMYADMIN_LOGIN);
}
