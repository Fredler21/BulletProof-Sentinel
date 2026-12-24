import Link from "next/link";
import { getCurrentRole, ROLE_LABEL } from "@/lib/server/roles";

export const dynamic = "force-dynamic";

export default async function ForbiddenPage(): Promise<React.ReactElement> {
  const role = await getCurrentRole();
  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-sentinel-faint">
        403
      </p>
      <h1 className="mt-2 text-xl font-semibold tracking-tight text-sentinel-fg">
        You do not have access to that page
      </h1>
      <p className="mt-3 text-sm text-sentinel-muted">
        Your role is{" "}
        <span className="text-sentinel-fg">
          {role ? ROLE_LABEL[role.role] : "unknown"}
        </span>
        . Ask a Super Admin to change it from the User Roles page.
      </p>
      <Link
        href="/dashboard"
        className="mt-6 inline-flex rounded-lg border border-sentinel-border px-4 py-2 text-sm text-sentinel-body transition-colors hover:border-sentinel-accent/50 hover:text-sentinel-fg"
      >
        Back to overview
      </Link>
    </div>
  );
}
