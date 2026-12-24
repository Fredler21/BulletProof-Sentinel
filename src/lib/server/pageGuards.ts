import { redirect } from "next/navigation";
import { requireRole, roleGateStatus } from "@/lib/server/roles";
import type { UserRole, UserRoleDoc } from "@/lib/types";

/**
 * Role gate for server components. API routes answer 401/403 as JSON; a page
 * should send the visitor somewhere useful instead of tripping the error
 * boundary with a generic "something went wrong".
 */
export async function requirePageRole(min: UserRole): Promise<UserRoleDoc> {
  try {
    return await requireRole(min);
  } catch (err) {
    if (roleGateStatus(err) === 403) redirect("/dashboard/forbidden");
    redirect("/login");
  }
}
