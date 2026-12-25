import { NextRequest, NextResponse } from "next/server";
import { canManageIntegrations } from "@/lib/server/integrations";
import {
  floodPerMinute,
  getDetectionSettings,
  parseDetectionInput,
  saveDetectionSettings,
} from "@/lib/server/detectionSettings";
import { requireRoleWithUser, roleGateStatus } from "@/lib/server/roles";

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
  const settings = await getDetectionSettings();
  return NextResponse.json({ settings, flood: { perMinute: floodPerMinute() } });
}

export async function PUT(req: NextRequest): Promise<Response> {
  const g = await gate();
  if (!g.ok) return g.res;
  const body = await req.json().catch(() => ({}));
  const parsed = parseDetectionInput(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: "invalid_input", message: parsed.error }, { status: 400 });
  }
  try {
    const settings = await saveDetectionSettings(parsed.value, g.uid);
    return NextResponse.json({ settings });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("[detections] save failed", err);
    return NextResponse.json({ error: "save_failed" }, { status: 500 });
  }
}
