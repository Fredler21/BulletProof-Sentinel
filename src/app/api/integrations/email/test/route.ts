import { NextRequest, NextResponse } from "next/server";
import {
  canManageIntegrations,
  getIntegrationSettings,
  parseRecipients,
} from "@/lib/server/integrations";
import { buildAlertEmail, sendEmail } from "@/lib/server/mailer";
import { checkRateLimit } from "@/lib/server/quotaGuard";
import { requireRoleWithUser, roleGateStatus } from "@/lib/server/roles";
import { sampleAlert } from "@/lib/server/sampleAlert";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

/** Sends the sample alert to the addresses given, or to the saved ones. */
export async function POST(req: NextRequest): Promise<Response> {
  let uid: string;
  try {
    const { user, role } = await requireRoleWithUser("viewer");
    if (!canManageIntegrations(role.role)) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    uid = user.uid;
  } catch (err) {
    const status = roleGateStatus(err);
    return NextResponse.json(
      { error: status === 403 ? "forbidden" : "unauthenticated" },
      { status },
    );
  }
  const limit = checkRateLimit("integrations:email-test", uid, 3, 60_000);
  if (!limit.allow) {
    return NextResponse.json(
      { error: "rate_limited", message: "Give the inbox a minute before the next test." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }
  if (!process.env.RESEND_API_KEY?.trim()) {
    return NextResponse.json(
      { error: "missing_key", message: "Set RESEND_API_KEY on the server before testing email." },
      { status: 400 },
    );
  }
  const body = (await req.json().catch(() => ({}))) as { emailRecipients?: unknown };
  let recipients: string[];
  if (body.emailRecipients !== undefined && body.emailRecipients !== null && body.emailRecipients !== "") {
    const parsed = parseRecipients(body.emailRecipients);
    if (!parsed.ok) {
      return NextResponse.json({ error: "invalid_input", message: parsed.error }, { status: 400 });
    }
    recipients = parsed.value;
  } else {
    recipients = (await getIntegrationSettings()).emailRecipients;
  }
  if (recipients.length === 0) {
    return NextResponse.json(
      { error: "missing_recipients", message: "Add an address first, or save the card and test again." },
      { status: 400 },
    );
  }
  const { alert, event } = sampleAlert();
  const delivery = await sendEmail(recipients, buildAlertEmail(alert, event));
  return NextResponse.json({ delivery });
}
