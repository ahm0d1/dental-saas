"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { platformApi, PlatformApiError } from "@/features/platform-admin/api";
import { useLocale } from "@/hooks";
import { AuditPreview, DashboardSnapshot } from "@/features/platform-admin/types";
import { EmptyBlock, ErrorBlock, formatWhen, LoadingBlock, Panel, StatusBadge } from "@/features/platform-admin/ui";

export default function PlatformDashboardPage() {
  const { t, locale, formatNumber } = useLocale();
  const [data, setData] = useState<DashboardSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    platformApi.dashboard().then(setData).catch((err: unknown) => {
      setError(err instanceof PlatformApiError ? err.message : t("platformAdmin.loadDashboardError", "Unable to load the dashboard."));
    }).finally(() => setLoading(false));
  }, [t]);

  useEffect(() => { load(); }, [load]);

  if (loading) return <LoadingBlock />;
  if (error || !data) return <ErrorBlock message={error || t("platformAdmin.loadDashboardError", "Unable to load the dashboard.")} onRetry={load} />;

  const cards = [
    { key: "clinics", label: t("platformAdmin.cardClinics", "Clinics"), value: data.clinics.total },
    { key: "active", label: t("platformAdmin.cardActiveClinics", "Active clinics"), value: data.clinics.active },
    { key: "inactive", label: t("platformAdmin.cardInactiveClinics", "Inactive clinics"), value: data.clinics.suspended },
    { key: "new", label: t("platformAdmin.cardNewClinics", "New ({days} days)").replace("{days}", formatNumber(data.clinics.new_window_days)), value: data.clinics.new },
    { key: "users", label: t("platformAdmin.cardUsers", "Users"), value: data.users.total },
    { key: "activeUsers", label: t("platformAdmin.cardActiveUsers", "Active users"), value: data.users.active },
    { key: "noOwner", label: t("platformAdmin.cardNoActiveOwner", "No active owner"), value: data.clinics.no_active_owner },
    { key: "noDoctors", label: t("platformAdmin.cardNoDoctors", "No doctors"), value: data.clinics.no_doctors },
    { key: "inactiveMemberships", label: t("platformAdmin.cardInactiveMemberships", "Inactive memberships"), value: data.clinics.inactive_memberships },
    { key: "integrity", label: t("platformAdmin.cardIntegrity", "Integrity issues"), value: data.clinics.integrity_issues },
  ];

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{t("platformAdmin.overviewTitle", "Platform overview")}</h1>
        <p className="mt-1 text-sm text-gray-500">{t("platformAdmin.overviewSubtitle", "Clinic access, ownership, and recent administrative activity.")}</p>
      </header>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {cards.map((card) => (
          <div key={card.key} className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
            <p className="text-xs uppercase tracking-wide text-gray-500">{card.label}</p>
            <p className="mt-2 text-2xl font-semibold text-gray-900 dark:text-white">{formatNumber(card.value)}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={t("platformAdmin.recentClinics", "Recently created clinics")}>
          {data.recent_clinics.length === 0 ? <EmptyBlock title={t("platformAdmin.noClinicsYet", "No clinics yet")} description={t("platformAdmin.noClinicsYetDescription", "New clinics will appear here.")} /> : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-800">
              {data.recent_clinics.map((clinic) => (
                <li key={clinic.id} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <Link href={`/admin/clinics/${clinic.id}`} className="font-medium text-brand-600 dark:text-brand-400">{clinic.name}</Link>
                    <p className="text-xs text-gray-500">{t("platformAdmin.clinicCreatedLine", "{subdomain} · {created}").replace("{subdomain}", clinic.subdomain).replace("{created}", formatWhen(clinic.created_at, locale))}</p>
                  </div>
                  <StatusBadge value={clinic.status} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={t("platformAdmin.recentStatus", "Recently suspended or activated")}>
          {data.recent_status_changes.length === 0 ? <EmptyBlock title={t("platformAdmin.noStatusChanges", "No status changes")} description={t("platformAdmin.noStatusChangesDescription", "Suspensions and reactivations are recorded in the audit log.")} /> : (
            <ActivityList items={data.recent_status_changes} />
          )}
        </Panel>
      </div>
      <Panel title={t("platformAdmin.recentActivity", "Recent admin activity")}>
        {data.recent_activity.length === 0 ? <EmptyBlock title={t("platformAdmin.noActivity", "No activity yet")} description={t("platformAdmin.noActivityDescription", "Important admin actions will be listed here.")} /> : <ActivityList items={data.recent_activity} />}
      </Panel>
    </div>
  );
}

function ActivityList({ items }: { items: AuditPreview[] }) {
  const { t, locale } = useLocale();
  return (
    <ul className="divide-y divide-gray-100 dark:divide-gray-800">
      {items.map((item) => {
        const typeLabel = t(`platformAdmin.targetType.${item.target_type}`, item.target_type);
        const target = item.target_id
          ? t("platformAdmin.auditTarget", "{type} {id}").replace("{type}", typeLabel).replace("{id}", item.target_id)
          : typeLabel;
        const meta = t("platformAdmin.auditMeta", "{admin} · {target}")
          .replace("{admin}", item.admin?.email ?? t("platformAdmin.unknownAdmin", "Unknown admin"))
          .replace("{target}", target);
        return (
          <li key={item.id} className="py-3 text-sm">
            <p className="font-medium text-gray-800 dark:text-white/90">{t(`platformAdmin.auditAction.${item.action}`, item.action)}</p>
            <p className="text-xs text-gray-500">{t("platformAdmin.activityWhen", "{meta} · {when}").replace("{meta}", meta).replace("{when}", formatWhen(item.created_at, locale))}</p>
          </li>
        );
      })}
    </ul>
  );
}
