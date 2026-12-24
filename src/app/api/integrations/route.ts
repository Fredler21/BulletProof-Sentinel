import { NextRequest, NextResponse } from "next/server";
import {
  canManageIntegrations,
  environmentStatus,
  getIntegrationSettings,
  parseIntegrationInput,
  saveIntegrationSettings,
} from "@/lib/server/integrations";
import { requireRoleWithUser, roleGateStatus } from "@/lib/server/roles";
import { UnsafeUrlError } from "@/lib/server/urlSafety";

export const dynamic = "force-dynamic";

async function gate(): Promise<
  { ok: true; uid: string } | { ok: false; res: Response }
> {
  try {
    const { user, role } = await requireRoleWithUser("viewer");
    if (!canManageIntegrations(role.role)) {
      return { ok: false, res: NextResponse.json({ error: "forbidden" }, { status: 403 }) };
    }
    return { ok: true, uid: user.uid };
  } catch (err) {
    const status = roleGateStatus(err);
    return {
      ok: false,
      res: NextResponse.json(
        { error: status === 403 ? "forbidden" : "unauthenticated" },
        { status },
      ),
    };
  }
}

export async function GET(): Promise<Response> {
  const g = await gate();
  if (!g.ok) return g.res;
  const settings = await getIntegrationSettings();
  return NextResponse.json({ settings, environment: environmentStatus() });
}

export async function PUT(req: NextRequest): Promise<Response> {
  const g = await gate();
  if (!g.ok) return g.res;
  const body = await req.json().catch(() => ({}));
  const parsed = parseIntegrationInput(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: "invalid_input", message: parsed.error }, { status: 400 });
  }
  try {
    const settings = await saveIntegrationSettings(parsed.value, g.uid);
    return NextResponse.json({ settings });
  } catch (err) {
    if (err instanceof UnsafeUrlError) {
      return NextResponse.json({ error: "unsafe_url", message: err.message }, { status: 400 });
    }
    // eslint-disable-next-line no-console
    console.error("[integrations] save failed", err);
    return NextResponse.json({ error: "save_failed" }, { status: 500 });
  }
}
