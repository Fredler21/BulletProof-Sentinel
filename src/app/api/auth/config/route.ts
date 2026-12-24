import { NextResponse } from "next/server";
import { noRolesAssignedYet } from "@/lib/server/roles";
import { signupMode } from "@/lib/server/signupPolicy";

export const dynamic = "force-dynamic";

/**
 * Public, non-sensitive hint for the signup page: whether creating an
 * account can succeed right now. A fresh deployment reports "bootstrap" so
 * the first operator knows they will become super-admin.
 */
export async function GET(): Promise<Response> {
  const mode = signupMode();
  let bootstrap = false;
  if (mode === "closed") {
    try {
      bootstrap = await noRolesAssignedYet();
    } catch {
      bootstrap = false;
    }
  }
  return NextResponse.json(
    { mode, bootstrap },
    { headers: { "Cache-Control": "no-store" } },
  );
}
