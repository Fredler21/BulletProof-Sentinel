import { NextRequest, NextResponse } from "next/server";
import {
  canManageIntegrations,
  parseEmailInput,
  saveEmailSettings,
} from "@/lib/server/integrations";
import { requireRoleWithUser, roleGateStatus } from "@/lib/server/roles";

export const dynamic = "force-dynamic";

/** Saves the Alert email card. Same gate as the webhook: administrators only. */
export async function PUT(req: NextRequest): Promise<Response> {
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
  const body = await req.json().catch(() => ({}));
  const parsed = parseEmailInput(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: "invalid_input", message: parsed.error }, { status: 400 });
  }
  try {
    const settings = await saveEmailSettings(parsed.value, uid);
    return NextResponse.json({ settings });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("[integrations] email save failed", err);
    return NextResponse.json({ error: "save_failed" }, { status: 500 });
  }
}
