import { NextResponse } from "next/server";
import {
  getUserRole,
  isValidRole,
  requireRole,
  roleGateStatus,
  setRole,
} from "@/lib/server/roles";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ uid: string }> },
): Promise<NextResponse> {
  let me;
  try {
    me = await requireRole("super-admin");
  } catch (err) {
    const status = roleGateStatus(err);
    return NextResponse.json(
      { error: status === 403 ? "forbidden" : "unauthenticated" },
      { status },
    );
  }
  const { uid } = await ctx.params;
  if (!uid || uid.length > 128) {
    return NextResponse.json({ error: "uid required" }, { status: 400 });
  }
  if (uid === me.uid) {
    return NextResponse.json(
      { error: "cannot change your own role" },
      { status: 400 },
    );
  }
  const body = (await req.json().catch(() => ({}))) as { role?: unknown };
  if (!isValidRole(body.role)) {
    return NextResponse.json({ error: "invalid role" }, { status: 400 });
  }
  const target = await getUserRole(uid);
  if (!target) {
    return NextResponse.json({ error: "user not found" }, { status: 404 });
  }
  await setRole(uid, body.role, me.uid, target.email);
  return NextResponse.json({ ok: true, uid, role: body.role });
}
