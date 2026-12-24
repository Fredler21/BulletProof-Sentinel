import { redirect } from "next/navigation";
import {
  canManageIntegrations,
  environmentStatus,
  getIntegrationSettings,
} from "@/lib/server/integrations";
import { requirePageRole } from "@/lib/server/pageGuards";
import { IntegrationsForm } from "@/app/dashboard/integrations/_components/IntegrationsForm";

export const dynamic = "force-dynamic";

export default async function IntegrationsPage(): Promise<React.ReactElement> {
  const role = await requirePageRole("viewer");
  if (!canManageIntegrations(role.role)) redirect("/dashboard/forbidden");
  const [settings, environment] = await Promise.all([
    getIntegrationSettings(),
    Promise.resolve(environmentStatus()),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-sentinel-fg">Integrations</h1>
        <p className="mt-1 max-w-2xl text-sm text-sentinel-muted">
          Where alerts go when something fires. Slack and Discord incoming webhooks work as
          they are; any endpoint that accepts JSON works too.
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-sentinel-fg">Deployment status</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {environment.map((s) => (
            <div key={s.key} className="surface p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium text-sentinel-fg">{s.label}</p>
                <span className={`badge ${s.on ? "badge-healthy" : "badge-muted"}`}>
                  {s.on ? "on" : "off"}
                </span>
              </div>
              <p className="mt-2 text-xs text-sentinel-muted">{s.detail}</p>
            </div>
          ))}
        </div>
        <p className="text-xs text-sentinel-faint">
          These come from environment variables on the server and change with the next deploy.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-sentinel-fg">Alert webhook</h2>
        <IntegrationsForm initial={settings} />
      </section>
    </div>
  );
}
