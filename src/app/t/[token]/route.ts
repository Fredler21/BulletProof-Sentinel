import { type NextRequest } from "next/server";
import { isStealthMode, trapHeaders } from "@/lib/server/honeypotMode";
import { checkRateLimit } from "@/lib/server/quotaGuard";
import { getRequestIp, getRequestUserAgent } from "@/lib/server/request";
import {
  findTripwireByToken,
  TOKEN_PATTERN,
  triggerTripwire,
} from "@/lib/server/tripwires";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Public trigger for web link tripwires. Every token, known or not, gets the
// same answer so a visitor cannot tell which links are being watched.

const STEALTH_404 = `<html>
<head><title>404 Not Found</title></head>
<body>
<center><h1>404 Not Found</h1></center>
<hr><center>nginx</center>
</body>
</html>
`;

const PLAYFUL_200 = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><title>Link expired</title>
<style>body{font-family:system-ui,sans-serif;color:#334155;background:#f8fafc;display:grid;place-items:center;min-height:100vh;margin:0}p{max-width:28rem;text-align:center;line-height:1.5}</style>
</head>
<body><p>This link has expired. If you were sent here by a colleague, ask them for a fresh one.</p></body>
</html>
`;

function respond(): Response {
  if (isStealthMode()) {
    return new Response(STEALTH_404, {
      status: 404,
      headers: {
        "content-type": "text/html; charset=utf-8",
        server: "nginx",
        "cache-control": "no-store",
      },
    });
  }
  return new Response(PLAYFUL_200, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      ...trapHeaders(),
    },
  });
}

async function handle(
  req: NextRequest,
  ctx: { params: Promise<{ token: string }> },
): Promise<Response> {
  const { token } = await ctx.params;
  const ip = getRequestIp(req);
  const limit = checkRateLimit("tripwire:url", ip ?? "unknown", 60, 60_000);
  if (TOKEN_PATTERN.test(token) && limit.allow) {
    const tripwire = await findTripwireByToken(token).catch(() => null);
    if (tripwire && tripwire.kind === "url") {
      await triggerTripwire(tripwire, {
        ip,
        userAgent: getRequestUserAgent(req),
        referer: req.headers.get("referer"),
        method: req.method,
        via: "url",
      });
    }
  }
  return respond();
}

export const GET = handle;
export const POST = handle;
export const HEAD = handle;
