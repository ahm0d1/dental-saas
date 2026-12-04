"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { platformApi, PlatformApiError } from "@/features/platform-admin/api";
import { PageMeta, PlatformUser } from "@/features/platform-admin/types";
import { EmptyBlock, ErrorBlock, Field, Filters, formatWhen, LoadingBlock, Pager, Select, StatusBadge } from "@/features/platform-admin/ui";
import { useLocale } from "@/hooks";
import { getEnumLabel } from "@/lib/i18n/enums";

export default function UsersPage() {
  const { t, locale } = useLocale();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [isActive, setIsActive] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<PlatformUser[]>([]);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    platformApi.users({ search: query, is_active: isActive, page, per_page: 15 }).then((result) => {
      setItems(result.items);
      setMeta(result.meta);
    }).catch((err: unknown) => setError(err instanceof PlatformApiError ? err.message : t("platformAdmin.loadUsersError", "Unable to load users."))).finally(() => setLoading(false));
  }, [query, isActive, page, t]);

  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{t("platformAdmin.users", "Users")}</h1>
      <p className="mt-1 mb-4 text-sm text-gray-500">{t("platformAdmin.usersSubtitle", "A person can belong to more than one clinic. Roles shown here are per membership, not a global role.")}</p>
      <Filters>
        <Field placeholder={t("platformAdmin.searchUser", "Search name or email")} value={search} onChange={(event) => { setPage(1); setSearch(event.target.value); }} />
        <Select value={isActive} onChange={(next) => { setPage(1); setIsActive(next); }} aria-label={t("platformAdmin.anyAccountStatus", "Any account status")}>
          <option value="">{t("platformAdmin.anyAccountStatus", "Any account status")}</option>
          <option value="true">{getEnumLabel("tenantStatus", "active", locale)}</option>
          <option value="false">{getEnumLabel("tenantStatus", "inactive", locale)}</option>
        </Select>
      </Filters>
      {loading ? <LoadingBlock /> : error ? <ErrorBlock message={error} onRetry={load} /> : items.length === 0 ? <EmptyBlock title={t("platformAdmin.noUsersFound", "No users found")} description={t("platformAdmin.tryDifferentSearch", "Try a different search.")} /> : (
        <div className="dental-table-shell overflow-hidden">
          <div className="max-w-full overflow-x-auto">
            <table className="dental-table">
              <thead className="dental-table-head">
                <tr>
                  <th className="dental-table-th">{t("platformAdmin.columnUser", "User")}</th>
                  <th className="dental-table-th">{t("platformAdmin.columnStatus", "Status")}</th>
                  <th className="dental-table-th">{t("platformAdmin.columnClinics", "Clinics")}</th>
                  <th className="dental-table-th">{t("platformAdmin.columnCreated", "Created")}</th>
                  <th className="dental-table-th">{t("platformAdmin.columnLastActivity", "Last activity")}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((user, index) => (
                  <tr key={user.id} className={`dental-table-row ${index % 2 === 1 ? "dental-table-row-alt" : ""}`}>
                    <td className="dental-table-td">
                      <Link href={`/admin/users/${user.id}`} className="font-medium text-brand-600 dark:text-brand-400">{user.name}</Link>
                      <p className="text-xs text-gray-500">{user.email}</p>
                    </td>
                    <td className="dental-table-td"><StatusBadge value={user.is_active} /></td>
                    <td className="dental-table-td text-gray-600 dark:text-gray-400">{membershipSummary(user, locale, t)}</td>
                    <td className="dental-table-td text-gray-500">{formatWhen(user.created_at, locale)}</td>
                    <td className="dental-table-td text-gray-500">{formatWhen(user.last_activity_at, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <Pager meta={meta} onPage={setPage} />
    </div>
  );
}

function membershipsOf(user: PlatformUser) {
  return Array.isArray(user.memberships) ? user.memberships : [];
}

function membershipSummary(user: PlatformUser, locale: "en" | "ar", t: (path: string, fallback?: string) => string): string {
  const memberships = membershipsOf(user);
  if (memberships.length === 0) return t("platformAdmin.noMemberships", "No memberships");
  const separator = t("platformAdmin.roleSeparator", ", ");
  return memberships.map((member) => {
    const clinic = member.clinic?.name ?? t("platformAdmin.clinicFallback", "Clinic");
    const roles = member.effective_roles.map((role) => getEnumLabel("role", role, locale)).join(separator);
    return t("platformAdmin.clinicWithRoles", "{clinic} ({roles})")
      .replace("{clinic}", clinic)
      .replace("{roles}", roles || t("platformAdmin.noRole", "No role"));
  }).join(t("platformAdmin.listSeparator", "; "));
}
