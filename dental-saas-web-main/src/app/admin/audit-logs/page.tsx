"use client";

import { useCallback, useEffect, useState } from "react";
import { platformApi, PlatformApiError } from "@/features/platform-admin/api";
import { AuditRecord, PageMeta } from "@/features/platform-admin/types";
import { EmptyBlock, ErrorBlock, Field, Filters, formatWhen, LoadingBlock, Pager } from "@/features/platform-admin/ui";
import { useLocale } from "@/hooks";

export default function AuditLogsPage() {
  const { t, locale } = useLocale();
  const [action, setAction] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<AuditRecord[]>([]);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(action), 300);
    return () => clearTimeout(timer);
  }, [action]);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    platformApi.auditLogs({ action: query, page, per_page: 20 }).then((result) => {
      setItems(result.items);
      setMeta(result.meta);
    }).catch((err: unknown) => setError(err instanceof PlatformApiError ? err.message : t("platformAdmin.loadAuditError", "Unable to load audit logs."))).finally(() => setLoading(false));
  }, [query, page, t]);

  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{t("platformAdmin.auditLogs", "Audit logs")}</h1>
      <p className="mt-1 mb-4 text-sm text-gray-500">{t("platformAdmin.auditSubtitle", "Platform admin actions only. Clinic users cannot read this log.")}</p>
      <Filters>
        <Field placeholder={t("platformAdmin.auditFilter", "Filter by action, for example clinic.suspended")} value={action} onChange={(event) => { setPage(1); setAction(event.target.value); }} className="min-w-72" />
      </Filters>
      {loading ? <LoadingBlock /> : error ? <ErrorBlock message={error} onRetry={load} /> : items.length === 0 ? <EmptyBlock title={t("platformAdmin.noAuditTitle", "No audit events")} description={t("platformAdmin.noAuditDescription", "Actions such as suspending a clinic will appear here.")} /> : (
        <div className="space-y-3">
          {items.map((item) => (
            <article key={item.id} className="rounded-2xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-medium text-gray-900 dark:text-white">{t(`platformAdmin.auditAction.${item.action}`, item.action)}</h2>
                <time className="text-xs text-gray-500">{formatWhen(item.created_at, locale)}</time>
              </div>
              <p className="mt-1 text-sm text-gray-500">{auditMeta(item, t)}</p>
              {(item.before || item.after) && (
                <pre className="mt-3 overflow-x-auto rounded-lg bg-gray-50 p-3 text-xs text-gray-700 dark:bg-white/5 dark:text-gray-300">{JSON.stringify({ before: item.before, after: item.after }, null, 2)}</pre>
              )}
            </article>
          ))}
        </div>
      )}
      <Pager meta={meta} onPage={setPage} />
    </div>
  );
}

function auditMeta(item: AuditRecord, t: (path: string, fallback?: string) => string): string {
  const admin = item.admin?.email ?? t("platformAdmin.unknownAdmin", "Unknown admin");
  const typeLabel = t(`platformAdmin.targetType.${item.target_type}`, item.target_type);
  const target = item.target_id
    ? t("platformAdmin.auditTarget", "{type} {id}").replace("{type}", typeLabel).replace("{id}", item.target_id)
    : typeLabel;
  const template = item.ip_address
    ? t("platformAdmin.auditMetaWithIp", "{admin} · {target} · {ip}")
    : t("platformAdmin.auditMeta", "{admin} · {target}");
  return template.replace("{admin}", admin).replace("{target}", target).replace("{ip}", item.ip_address ?? "");
}
