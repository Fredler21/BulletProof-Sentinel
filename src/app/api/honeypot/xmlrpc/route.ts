import { type NextRequest } from "next/server";
import { triggerTrap } from "@/lib/server/honeypots";
import { recordSecurityEvent } from "@/lib/server/events";
import { getRequestIp, getRequestUserAgent } from "@/lib/server/request";
import { isSentinelOperator } from "@/lib/server/operator";
import { isStealthMode } from "@/lib/server/honeypotMode";
import { parseXmlRpcCall, xmlRpcFault } from "@/lib/server/xmlrpc";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The trap record every xmlrpc.php probe is counted against.
const XMLRPC_TRAP_PATH = "/honeypot/xmlrpc";

const MAX_BODY_BYTES = 256 * 1024;

function headersFor(contentType: string): Record<string, string> {
  const h: Record<string, string> = {
    "content-type": contentType,
    "cache-control": "no-store",
  };
  if (isStealthMode()) {
    h["x-powered-by"] = "PHP/7.4.33";
  } else {
    h["x-sentinel-trap"] = "1";
    h["x-sentinel-notice"] = "This isn't WordPress. It's WordTrap. Patent pending.";
    h["x-powered-by"] = "WordPress 4.2 (lying)";
  }
  return h;
}

/** WordPress answers every non-POST request with this exact line. */
function methodNotAllowed(): Response {
  return new Response("XML-RPC server accepts POST requests only.", {
    status: 405,
    headers: { ...headersFor("text/plain; charset=UTF-8"), allow: "POST" },
  });
}

export async function GET(): Promise<Response> {
  return methodNotAllowed();
}

export async function HEAD(): Promise<Response> {
  return methodNotAllowed();
}

export async function POST(req: NextRequest): Promise<Response> {
  const ip = getRequestIp(req);
  const userAgent = getRequestUserAgent(req);

  let body = "";
  try {
    body = (await req.text()).slice(0, MAX_BODY_BYTES);
  } catch {
    /* unreadable body: treat as an empty call */
  }
  const call = parseXmlRpcCall(body);

  const isOperator = await isSentinelOperator();
  if (!isOperator) {
    await triggerTrap(XMLRPC_TRAP_PATH, {
      ip,
      userAgent,
      method: "POST",
      trapPath: XMLRPC_TRAP_PATH,
    });
    if (call.username !== null || call.password !== null) {
      const username = (call.username ?? "").slice(0, 200);
      const password = call.password ?? "";
      await recordSecurityEvent({
        type: "honeypot.credentials",
        severity: "high",
        message: `Credential attempt on /xmlrpc.php (${call.method ?? "unknown"}): ${
          username || "(empty)"
        } / ${password ? "***" : "(empty)"}`,
        ip,
        userAgent,
        route: XMLRPC_TRAP_PATH,
        metadata: {
          username,
          passwordLength: password.length,
          method: call.method ?? "",
          multicall: call.multicall,
          callCount: call.callCount,
          publicPath: "/xmlrpc.php",
        },
      });
    }
  }

  const xml =
    call.method === null
      ? xmlRpcFault(-32700, "parse error. not well formed")
      : call.username !== null || call.password !== null || call.method === "system.multicall"
        ? xmlRpcFault(403, "Incorrect username or password.")
        : /^(wp|metaWeblog|blogger|mt|pingback|system|demo)\./.test(call.method)
          ? xmlRpcFault(403, "Incorrect username or password.")
          : xmlRpcFault(-32601, `server error. requested method ${call.method} does not exist`);

  return new Response(xml, {
    status: 200,
    headers: headersFor("text/xml; charset=UTF-8"),
  });
}
