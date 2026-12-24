import { type NextRequest } from "next/server";
import { triggerTrap } from "@/lib/server/honeypots";
import { recordSecurityEvent } from "@/lib/server/events";
import { getRequestIp, getRequestUserAgent } from "@/lib/server/request";
import { isSentinelOperator } from "@/lib/server/operator";
import { isStealthMode } from "@/lib/server/honeypotMode";
import {
  summarizeFormData,
  summarizeRawBody,
  type UploadSummary,
} from "@/lib/server/uploadTrap";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The trap record every upload probe is counted against.
const UPLOAD_TRAP_PATH = "/honeypot/upload";

const MAX_RAW_BYTES = 2 * 1024 * 1024;

function htmlHeaders(): Record<string, string> {
  const h: Record<string, string> = {
    "content-type": "text/html; charset=UTF-8",
    "cache-control": "no-store",
  };
  if (isStealthMode()) {
    h["x-powered-by"] = "PHP/7.4.33";
  } else {
    h["x-sentinel-trap"] = "1";
    h["x-sentinel-notice"] = "Thanks for the file. We kept the hash and dropped the rest.";
  }
  return h;
}

function page(body: string): string {
  return (
    "<!DOCTYPE html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><title>File Upload</title>" +
    "<style>body{font-family:Arial,Helvetica,sans-serif;background:#f4f4f4;color:#333;margin:0;padding:48px 16px}" +
    ".box{max-width:520px;margin:0 auto;background:#fff;border:1px solid #ddd;padding:24px 28px}" +
    "h1{font-size:20px;margin:0 0 16px}input[type=file]{display:block;margin:12px 0}" +
    "button{background:#2c6fb6;color:#fff;border:0;padding:8px 16px;font-size:14px}p{font-size:14px}</style></head>" +
    `<body><div class="box">${body}</div></body></html>`
  );
}

export async function GET(): Promise<Response> {
  const body =
    "<h1>File Upload</h1>" +
    "<form method=\"post\" enctype=\"multipart/form-data\">" +
    "<label>Select a file to upload:<input type=\"file\" name=\"file\" required></label>" +
    "<input type=\"hidden\" name=\"dir\" value=\"uploads/\">" +
    "<button type=\"submit\" name=\"submit\">Upload File</button></form>" +
    "<p>Allowed: jpg, png, gif, pdf, zip. Max size 8 MB.</p>";
  return new Response(page(body), { status: 200, headers: htmlHeaders() });
}

async function summarize(req: NextRequest): Promise<UploadSummary | null> {
  const contentType = req.headers.get("content-type") ?? "";
  if (/multipart\/form-data|application\/x-www-form-urlencoded/i.test(contentType)) {
    try {
      return await summarizeFormData(await req.formData());
    } catch {
      /* fall through to raw handling */
    }
  }
  try {
    const bytes = new Uint8Array(await req.arrayBuffer());
    if (bytes.byteLength === 0) return null;
    return summarizeRawBody(bytes.subarray(0, MAX_RAW_BYTES), contentType || null);
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest): Promise<Response> {
  const ip = getRequestIp(req);
  const userAgent = getRequestUserAgent(req);
  const contentType = (req.headers.get("content-type") ?? "").slice(0, 120);
  const summary = await summarize(req);

  const isOperator = await isSentinelOperator();
  if (!isOperator) {
    await triggerTrap(UPLOAD_TRAP_PATH, {
      ip,
      userAgent,
      method: "POST",
      trapPath: UPLOAD_TRAP_PATH,
    });
    if (summary && summary.files.length > 0) {
      await recordSecurityEvent({
        type: "honeypot.upload",
        severity: "critical",
        message: `Webshell upload attempt on /upload.php: ${summary.headline}`,
        ip,
        userAgent,
        route: UPLOAD_TRAP_PATH,
        metadata: {
          files: summary.files.map((f) => f.name).join(", ").slice(0, 600),
          totalBytes: summary.totalBytes,
          sha256: summary.files[0].sha256,
          extension: summary.files[0].extension,
          contentType,
          publicPath: "/upload.php",
        },
      });
    }
  }

  const name = summary?.files[0]?.name ?? "file";
  const body =
    "<h1>File Upload</h1>" +
    `<p>File uploaded successfully to /uploads/${name}</p>` +
    "<p><a href=\"\">Upload another file</a></p>";
  return new Response(page(body), { status: 200, headers: htmlHeaders() });
}
