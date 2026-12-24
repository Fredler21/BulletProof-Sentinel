import type { NextRequest } from "next/server";
import { PHPMYADMIN_LOGIN, decoyCredentialPost, decoyLoginPage } from "@/lib/server/decoyLogins";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(req: NextRequest): Promise<Response> {
  return decoyLoginPage(req, PHPMYADMIN_LOGIN);
}

export function POST(req: NextRequest): Promise<Response> {
  return decoyCredentialPost(req, PHPMYADMIN_LOGIN);
}
