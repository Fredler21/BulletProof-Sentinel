import type { Metadata } from "next";
import { currentUserCanRespond } from "@/lib/server/roles";
import { requireSessionUser } from "@/lib/server/session";
import { LiveConsole } from "@/app/dashboard/live/_components/LiveConsole";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Live console",
};

export default async function LiveDashboardPage(): Promise<React.ReactElement> {
  await requireSessionUser();
  const canRespond = await currentUserCanRespond();
  // The live view is a terminal: it keeps the night palette in both shifts.
  return (
    <div className="dark text-sentinel-fg">
      <LiveConsole canRespond={canRespond} />
    </div>
  );
}
