"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { FormField } from "@/components/common/FormField";
import { platformApi, PlatformApiError } from "@/features/platform-admin/api";
import { ClinicSummary, ClinicUsage, PageMeta } from "@/features/platform-admin/types";
import { EmptyBlock, ErrorBlock, Field, Filters, formatWhen, LoadingBlock, Pager, Select, StatusBadge } from "@/features/platform-admin/ui";
import Badge from "@/components/ui/badge/Badge";
import Button from "@/components/ui/button/Button";
import { Modal } from "@/components/ui/modal";
import { useLocale, useToast } from "@/hooks";
import { getEnumLabel } from "@/lib/i18n/enums";

const issueFilters = [
  "no_members",
  "no_active_owner",
  "no_doctors",
  "inactive_memberships",
  "deactivated_owner",
  "duplicate_name",
  "suspended_with_active_members",
] as const;

export default function ClinicsPage() {
  const { t, locale, formatNumber } = useLocale();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [issue, setIssue] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<ClinicSummary[]>([]);
  const [usageByTenant, setUsageByTenant] = useState<Map<string, ClinicUsage> | null>(null);
  const [usageFailed, setUsageFailed] = useState(false);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const loadGeneration = useRef(0);
  const usageGeneration = useRef(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [subdomain, setSubdomain] = useState("");
  const [clinicLocale, setClinicLocale] = useState("ar");
  const [busy, setBusy] = useState(false);
  const [createErrors, setCreateErrors] = useState<Record<string, string[]>>({});
  const [createOpen, setCreateOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const loadUsage = useCallback(() => {
    const generation = ++usageGeneration.current;
    return platformApi.clinicsUsage().then(
      (rows) => {
        if (generation !== usageGeneration.current) return null;
        setUsageByTenant(usageByTenantId(rows));
        setUsageFailed(false);
        return rows;
      },
      () => {
        if (generation !== usageGeneration.current) return null;
        setUsageByTenant(null);
        setUsageFailed(true);
        return null;
      },
    );
  }, []);

  const load = useCallback(() => {
    const generation = ++loadGeneration.current;
    setLoading(true);
    setError(null);
    const clinicsRequest = platformApi.clinics({ search: query, status, issue, page, per_page: 15 });
    const usageRequest = loadUsage();
    Promise.all([clinicsRequest, usageRequest]).then(([result]) => {
      if (generation !== loadGeneration.current) return;
      setItems(result.items);
      setMeta(result.meta);
    }).catch((err: unknown) => {
      if (generation !== loadGeneration.current) return;
      setError(err instanceof PlatformApiError ? err.message : t("platformAdmin.loadClinicsError", "Unable to load clinics."));
    }).finally(() => {
      if (generation === loadGeneration.current) setLoading(false);
    });
  }, [query, status, issue, page, t, loadUsage]);

  useEffect(() => { load(); }, [load]);

  const createClinic = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setCreateErrors({});
    try {
      const clinic = await platformApi.createClinic({ name, subdomain, locale: clinicLocale });
      router.push(`/admin/clinics/${clinic.id}`);
    } catch (err: unknown) {
      if (err instanceof PlatformApiError && err.status === 422 && err.errors && Object.keys(err.errors).length > 0) {
        setCreateErrors(err.errors);
      } else {
        toast.error(err instanceof PlatformApiError && err.message ? err.message : t("platformAdmin.createClinicError", "Could not create the clinic."));
      }
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{t("platformAdmin.clinics", "Clinics")}</h1>
          <p className="mt-1 text-sm text-gray-500">{t("platformAdmin.clinicsSubtitle", "Add a clinic, then assign its owner from the clinic page.")}</p>
        </div>
        <Button size="sm" onClick={() => { setCreateErrors({}); setCreateOpen(true); }}>{t("platformAdmin.addClinic", "Add clinic")}</Button>
      </div>
      <Modal isOpen={createOpen} onClose={() => { if (!busy) setCreateOpen(false); }} className="max-w-md p-5 sm:p-6">
        <h3 className="pe-12 text-lg font-semibold text-gray-800 dark:text-white">{t("platformAdmin.addClinic", "Add clinic")}</h3>
        <form onSubmit={(event) => void createClinic(event)} className="mt-4 grid gap-3">
          <FormField label={t("platformAdmin.clinicName", "Clinic name")} required error={createErrors.name}>
            <Field placeholder={t("platformAdmin.clinicName", "Clinic name")} value={name} onChange={(event) => setName(event.target.value)} required aria-label={t("platformAdmin.clinicName", "Clinic name")} />
          </FormField>
          <FormField label={t("platformAdmin.subdomain", "Clinic ID")} required error={createErrors.subdomain} hint={t("platformAdmin.subdomainHint", "Lowercase letters, numbers and - only, e.g. dr-ayman")}>
            <Field placeholder={t("platformAdmin.subdomain", "Clinic ID")} value={subdomain} onChange={(event) => setSubdomain(event.target.value.toLowerCase())} required aria-label={t("platformAdmin.subdomain", "Clinic ID")} />
          </FormField>
          <FormField label={t("platformAdmin.locale", "Locale")} error={createErrors.locale}>
            <Select value={clinicLocale} onChange={setClinicLocale} aria-label={t("platformAdmin.locale", "Locale")}>
              <option value="ar">{t("platformAdmin.localeAr", "Arabic")}</option>
              <option value="en">{t("platformAdmin.localeEn", "English")}</option>
            </Select>
          </FormField>
          <Button size="sm" disabled={busy}>{t("platformAdmin.createClinicSubmit", "Create clinic")}</Button>
        </form>
      </Modal>
      <Filters>
        <Field placeholder={t("platformAdmin.searchClinic", "Search name or subdomain")} value={search} onChange={(event) => { setPage(1); setSearch(event.target.value); }} />
        <Select value={status} onChange={(next) => { setPage(1); setStatus(next); }} aria-label={t("platformAdmin.columnStatus", "Status")}>
          <option value="">{t("platformAdmin.allStatuses", "All statuses")}</option>
          <option value="active">{getEnumLabel("tenantStatus", "active", locale)}</option>
          <option value="inactive">{getEnumLabel("tenantStatus", "inactive", locale)}</option>
        </Select>
        <Select value={issue} onChange={(next) => { setPage(1); setIssue(next); }} aria-label={t("platformAdmin.allClinics", "All clinics")}>
          <option value="">{t("platformAdmin.allClinics", "All clinics")}</option>
          {issueFilters.map((key) => (
            <option key={key} value={key}>{t(`platformAdmin.issue.${key}`, key)}</option>
          ))}
        </Select>
      </Filters>
      {loading ? <LoadingBlock /> : error ? <ErrorBlock message={error} onRetry={load} /> : items.length === 0 ? (
        <EmptyBlock title={t("platformAdmin.noClinicsFound", "No clinics found")} description={t("platformAdmin.tryDifferentFilter", "Try a different search or filter.")} />
      ) : (
        <>
        {usageFailed && (
          <div className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100" role="status">
            <span>{t("platformAdmin.usageLoadError", "Could not load usage data.")}</span>
            <Button variant="outline" size="sm" onClick={() => { void loadUsage(); }}>{t("platformAdmin.retry", "Retry")}</Button>
          </div>
        )}
        <div className="dental-table-shell overflow-hidden">
          <div className="max-w-full overflow-x-auto">
            <table className="dental-table">
              <thead className="dental-table-head">
                <tr>
                  <th className="dental-table-th">{t("platformAdmin.columnClinic", "Clinic")}</th>
                  <th className="dental-table-th">{t("platformAdmin.columnStatus", "Status")}</th>
                  <th className="dental-table-th">{t("platformAdmin.columnAlerts", "Alerts")}</th>
                  <th className="dental-table-th">{t("platformAdmin.columnActiveUsers", "Active users (30d) / members")}</th>
                  <th className="dental-table-th">{t("platformAdmin.columnAppointments30d", "Appointments (30d)")}</th>
                  <th className="dental-table-th">{t("platformAdmin.columnLastActivity", "Last activity")}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((clinic, index) => {
                  const usage = usageByTenant?.get(clinic.id);
                  const activeUsers = usage && typeof usage.active_users_count === "number"
                    ? `${formatNumber(usage.active_users_count)} / ${formatNumber(clinic.counts.members)}`
                    : "—";
                  return (
                    <tr key={clinic.id} className={`dental-table-row ${index % 2 === 1 ? "dental-table-row-alt" : ""}`}>
                      <td className="dental-table-td">
                        <Link href={`/admin/clinics/${clinic.id}`} className="font-medium text-brand-600 dark:text-brand-400">{clinic.name}</Link>
                        <p className="text-xs text-gray-500">{clinic.subdomain}</p>
                      </td>
                      <td className="dental-table-td"><StatusBadge value={clinic.status} /></td>
                      <td className="dental-table-td"><Alerts issues={clinic.issues} /></td>
                      <td className="dental-table-td" title={t("platformAdmin.activeUsersHint", "Active in the last 30 days / all members")}>{activeUsers}</td>
                      <td className="dental-table-td"><UsageWindow usage={usage} metric="appointments" formatNumber={formatNumber} /></td>
                      <td className="dental-table-td text-gray-500">{usage ? <LastActivity at={usage.last_activity_at} /> : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        </>
      )}
      <Pager meta={meta} onPage={setPage} />
    </div>
  );
}

const RELATIVE_UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ["year", 60 * 60 * 24 * 365],
  ["month", 60 * 60 * 24 * 30],
  ["day", 60 * 60 * 24],
  ["hour", 60 * 60],
  ["minute", 60],
  ["second", 1],
];

function usageByTenantId(rows: ClinicUsage[]): Map<string, ClinicUsage> {
  const map = new Map<string, ClinicUsage>();
  rows.forEach((row) => {
    if (row?.tenant_id) map.set(row.tenant_id, row);
  });
  return map;
}

function formatRelative(value: string, locale: string): string | null {
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return null;
  const seconds = Math.round((time - Date.now()) / 1000);
  const elapsed = Math.abs(seconds);
  const match = RELATIVE_UNITS.find(([, size]) => elapsed >= size) ?? RELATIVE_UNITS[RELATIVE_UNITS.length - 1];
  const [unit, size] = match;
  return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(Math.round(seconds / size), unit);
}

function LastActivity({ at }: { at: string | null }) {
  const { t, locale } = useLocale();
  if (!at) return <>{t("platformAdmin.usageNever", "Never")}</>;
  const relative = formatRelative(at, locale);
  if (!relative) return <>—</>;
  return <time dateTime={at} title={formatWhen(at, locale)}>{relative}</time>;
}

function Alerts({ issues }: { issues: ClinicSummary["issues"] }) {
  const { t, formatNumber } = useLocale();
  if (issues.length === 0) return <span className="text-gray-400">{t("platformAdmin.noAlerts", "No alerts")}</span>;
  const color = issues.some((issue) => issue.severity === "critical")
    ? "error"
    : issues.some((issue) => issue.severity === "warning") ? "warning" : "info";
  const details = issues.map((issue) => t(`platformAdmin.issueMessage.${issue.code}`, issue.message)).join("\n");
  return (
    <span title={details}>
      <Badge size="sm" color={color}>
        {t("platformAdmin.alertsCount", "{count} alerts").replace("{count}", formatNumber(issues.length))}
      </Badge>
    </span>
  );
}

function UsageWindow({
  usage,
  metric,
  formatNumber,
}: {
  usage: ClinicUsage | undefined;
  metric: "appointments";
  formatNumber: (value: number | string | null | undefined) => string;
}) {
  const { t } = useLocale();
  const total = usage?.counts_30d?.[metric];
  const recent = usage?.counts_7d?.[metric];
  if (typeof total !== "number" || typeof recent !== "number") return <>—</>;
  const recentLabel = t("platformAdmin.usageLast7Days", "7d: {count}").replace("{count}", formatNumber(recent));
  return (
    <div>
      <div>{formatNumber(total)}</div>
      <p className="text-xs text-gray-500" title={recentLabel}>{recentLabel}</p>
    </div>
  );
}
