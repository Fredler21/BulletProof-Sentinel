import { requireSessionUser } from "@/lib/server/session";
import { LiveCommandCenter } from "@/app/dashboard/live/_components/LiveCommandCenter";

export const dynamic = "force-dynamic";

export default async function LiveDashboardPage(): Promise<React.ReactElement> {
  await requireSessionUser();
  // The theatre view is a terminal: it keeps the night palette in both shifts.
  return (
    <div className="dark text-sentinel-fg">
      <LiveCommandCenter />
    </div>
  );
}
