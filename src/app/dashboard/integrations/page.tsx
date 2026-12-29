import { redirect } from "next/navigation";
import {
  canManageIntegrations,
  environmentStatus,
  getIntegrationSettings,
} from "@/lib/server/integrations";
import { floodPerMinute, getDetectionSettings } from "@/lib/server/detectionSettings";
import { requirePageRole } from "@/lib/server/pageGuards";
import { DetectionsForm } from "@/app/dashboard/integrations/_components/DetectionsForm";
import { EmailForm } from "@/app/dashboard/integrations/_components/EmailForm";
import { IntegrationsForm } from "@/app/dashboard/integrations/_components/IntegrationsForm";

export const dynamic = "force-dynamic";

export default async function IntegrationsPage(): Promise<React.ReactElement> {
  const role = await requirePageRole("viewer");
  if (!canManageIntegrations(role.role)) redirect("/dashboard/forbidden");
  const [settings, environment, detections, flood] = await Promise.all([
    getIntegrationSettings(),
    Promise.resolve(environmentStatus()),
    getDetectionSettings(),
    Promise.resolve(floodPerMinute()),
  ]);

  return (
    <div className="space-y-6">
      <div className="page-head">
        <h1 className="text-headline-md">Integrations</h1>
        <p className="mt-1 max-w-2xl text-sm text-sentinel-muted">
          Where alerts go when something fires. Slack and Discord incoming webhooks work as
          they are, any endpoint that accepts JSON works too, and email goes out through Resend.
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-sentinel-fg">Deployment status</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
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
        <h2 className="text-sm font-medium text-sentinel-fg">Detections</h2>
        <DetectionsForm initial={detections} floodPerMinute={flood} />
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-medium text-sentinel-fg">Alert webhook</h2>
        <IntegrationsForm initial={settings} />
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-sm font-medium text-sentinel-fg">Alert email</h2>
          <p className="mt-1 text-xs text-sentinel-muted">
            One email per alert, the moment it is raised, at most 60 an hour. Needs RESEND_API_KEY on
            the server; the sender is ALERT_EMAIL_FROM.
          </p>
        </div>
        <EmailForm initial={settings} keyPresent={environment.some((s) => s.key === "email" && s.on)} />
      </section>
    </div>
  );
}
