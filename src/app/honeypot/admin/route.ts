import type { NextRequest } from "next/server";
import { ADMIN_LOGIN, decoyCredentialPost, decoyLoginPage } from "@/lib/server/decoyLogins";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(req: NextRequest): Promise<Response> {
  return decoyLoginPage(req, ADMIN_LOGIN);
}

export function POST(req: NextRequest): Promise<Response> {
  return decoyCredentialPost(req, ADMIN_LOGIN);
}
