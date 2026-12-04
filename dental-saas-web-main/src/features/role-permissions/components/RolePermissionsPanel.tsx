"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ErrorState } from "@/components/common/ErrorState";
import { TableSkeleton } from "@/components/common/LoadingSkeleton";
import { useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import {
  rolePermissionApi,
  RolePermissionCatalogEntry,
  RolePermissionRole,
} from "@/features/role-permissions/api";
import Checkbox from "@/components/form/input/Checkbox";

const HIDDEN_PERMISSION_KEYS = new Set(["payment:edit", "payment:delete"]);

function permissionArea(key: string): string {
  return key.split(":")[0] ?? key;
}

function permissionAction(key: string): string {
  return key.split(":")[1] ?? key;
}

function englishGroupFallback(area: string): string {
  return area.replace(/([A-Z])/g, " $1").replace(/^./, (char) => char.toUpperCase());
}

export function RolePermissionsPanel() {
  const { t } = useLocale();
  const { toast } = useToast();
  const [roles, setRoles] = useState<RolePermissionRole[]>([]);
  const [catalog, setCatalog] = useState<RolePermissionCatalogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    rolePermissionApi
      .get()
      .then((payload) => {
        setRoles(payload.roles);
        setCatalog(payload.catalog);
      })
      .catch((err: unknown) => {
        setError(err instanceof ApiError ? err.message : t("rolePermissions.loadError", "Could not load role permissions."));
      })
      .finally(() => setLoading(false));
  }, [t]);

  const translatePermission = (key: string, fallback: string) => {
    const area = permissionArea(key);
    const action = permissionAction(key);
    return t(`rolePermissions.permissions.${area}.${action}`, fallback);
  };

  const translateGroup = (area: string) =>
    t(`rolePermissions.groups.${area}`, englishGroupFallback(area));

  const translateRole = (roleName: string, fallback: string) =>
    t(`enums.role.${roleName}`, fallback);

  const groups = useMemo(() => {
    const buckets = new Map<string, RolePermissionCatalogEntry[]>();
    catalog.forEach((entry) => {
      if (HIDDEN_PERMISSION_KEYS.has(entry.key)) return;
      const area = permissionArea(entry.key);
      const items = buckets.get(area) ?? [];
      items.push(entry);
      buckets.set(area, items);
    });
    return Array.from(buckets.entries());
  }, [catalog]);

  function toggle(roleName: string, key: string) {
    setRoles((current) =>
      current.map((role) =>
        role.name === roleName
          ? { ...role, permissions: { ...role.permissions, [key]: !role.permissions[key] } }
          : role
      )
    );
  }

  async function save() {
    setSaving(true);
    try {
      let latest = roles;
      for (const role of roles) {
        latest = (await rolePermissionApi.update(role.name, role.permissions)).roles;
      }
      setRoles(latest);
      toast.success(t("rolePermissions.saved", "Permissions saved. Staff see the change the next time the app loads their account."));
    } catch (err: unknown) {
      toast.error(err instanceof ApiError ? err.message : t("rolePermissions.saveError", "Could not save role permissions."));
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <TableSkeleton rows={8} columns={4} />;
  }

  if (error) {
    return <ErrorState message={error} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {t("rolePermissions.subtitle", "Choose what doctors and receptionists can do in this clinic. Your owner access stays full.")}
        </p>
        <button
          type="button"
          onClick={save}
          disabled={saving || roles.length === 0}
          className="inline-flex shrink-0 items-center justify-center px-4 py-2.5 text-sm font-medium text-white bg-brand-500 rounded-md hover:bg-brand-600 disabled:opacity-60"
        >
          {saving ? t("rolePermissions.saving", "Saving...") : t("rolePermissions.save", "Save changes")}
        </button>
      </div>

      <div className="overflow-x-auto rounded-sm border border-gray-200 bg-white shadow-xs dark:border-gray-800 dark:bg-gray-900">
        <table className="min-w-full ltr:text-left rtl:text-right text-sm">
          <thead>
            <tr className="border-b border-gray-100 text-xs uppercase text-gray-500 dark:border-gray-800">
              <th className="px-4 py-3">{t("common.actions", "Actions")}</th>
              {roles.map((role) => (
                <th key={role.name} className="px-4 py-3">
                  {translateRole(role.name, role.label)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map(([area, entries]) => (
              <React.Fragment key={area}>
                <tr className="bg-gray-50 dark:bg-gray-800/60">
                  <td colSpan={roles.length + 1} className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
                    {translateGroup(area)}
                  </td>
                </tr>
                {entries.map((entry) => (
                  <tr key={entry.key} className="border-b border-gray-50 dark:border-gray-800">
                    <td className="px-4 py-2 text-gray-700 dark:text-gray-200">
                      {translatePermission(entry.key, entry.label)}
                    </td>
                    {roles.map((role) => (
                      <td key={role.name} className="px-4 py-2">
                        <Checkbox
                          checked={Boolean(role.permissions[entry.key])}
                          onChange={() => toggle(role.name, entry.key)}
                          aria-label={`${translateRole(role.name, role.label)} ${translatePermission(entry.key, entry.label)}`}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
