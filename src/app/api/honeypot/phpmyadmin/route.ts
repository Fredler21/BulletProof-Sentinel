import { NextResponse, type NextRequest } from "next/server";
import { triggerTrap } from "@/lib/server/honeypots";
import { recordSecurityEvent } from "@/lib/server/events";
import { getRequestIp, getRequestUserAgent } from "@/lib/server/request";
import { isSentinelOperator } from "@/lib/server/operator";
import { isStealthMode } from "@/lib/server/honeypotMode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TRAP_PATH = "/honeypot/phpmyadmin";

export async function POST(req: NextRequest): Promise<Response> {
  const ip = getRequestIp(req);
  const userAgent = getRequestUserAgent(req);
  let username = "";
  let password = "";
  let server = "";
  try {
    const form = await req.formData();
    username = String(form.get("pma_username") ?? form.get("username") ?? "").slice(0, 200);
    password = String(form.get("pma_password") ?? form.get("password") ?? "").slice(0, 200);
    server = String(form.get("server") ?? "").slice(0, 20);
  } catch {
    /* ignore body parse errors */
  }

  const isOperator = await isSentinelOperator();
  if (!isOperator) {
    await triggerTrap(TRAP_PATH, { ip, userAgent, method: "POST" });
    await recordSecurityEvent({
      type: "honeypot.credentials",
      severity: "high",
      message: `Credential attempt on /phpmyadmin: ${username || "(empty)"} / ${
        password ? "***" : "(empty)"
      }`,
      ip,
      userAgent,
      route: TRAP_PATH,
      metadata: {
        username,
        passwordLength: password.length,
        server,
        publicPath: "/phpmyadmin",
      },
    });
  }

  // Back to the login with the MySQL error phpMyAdmin shows for a bad login.
  const url = new URL(TRAP_PATH + "?err=1", req.url);
  const res = NextResponse.redirect(url, { status: 303 });
  if (isStealthMode()) {
    res.headers.set("X-Powered-By", "PHP/7.4.33");
  } else {
    res.headers.set("X-Sentinel-Trap", "1");
    res.headers.set("X-Sentinel-Notice", "This isn't phpMyAdmin. The only table here is the one you just sat at.");
  }
  return res;
}
