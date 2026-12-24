import { requireSessionUser } from "@/lib/server/session";
import { currentUserCanRespond } from "@/lib/server/roles";
import { listTripwiresForUser } from "@/lib/server/tripwires";
import { TripwireManager } from "@/app/dashboard/tripwires/_components/TripwireManager";

export const dynamic = "force-dynamic";

export default async function TripwiresPage(): Promise<React.ReactElement> {
  const user = await requireSessionUser();
  const [tripwires, canRespond] = await Promise.all([
    listTripwiresForUser(user.uid),
    currentUserCanRespond(),
  ]);
  const triggered = tripwires.filter((t) => t.hits > 0).length;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-sentinel-fg">Tripwires</h1>
          <p className="mt-1 max-w-2xl text-sm text-sentinel-muted">
            Canary tokens you plant where only an intruder would look: a link in a
            backup, a key in a config file, a bookmark in a shared drive. Nobody
            legitimate uses them, so one hit is a real signal.
          </p>
        </div>
        <div className="flex gap-2 text-xs text-sentinel-muted">
          <span className="badge badge-muted">{tripwires.length} planted</span>
          <span className={`badge ${triggered > 0 ? "badge-high" : "badge-healthy"}`}>
            {triggered} triggered
          </span>
        </div>
      </div>

      <TripwireManager tripwires={tripwires} canRespond={canRespond} />
    </div>
  );
}
