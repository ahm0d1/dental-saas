"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { DataTable, Column } from "@/components/common/DataTable";
import { ErrorState } from "@/components/common/ErrorState";
import { TableSkeleton } from "@/components/common/LoadingSkeleton";
import Badge from "@/components/ui/badge/Badge";
import { useLocale, useTableFilters, useToast } from "@/hooks";
import { pickLocalizedTreatmentName } from "@/features/treatments/utils/localizedTreatmentName";
import { ApiError } from "@/lib/api";
import { PaginationMeta, TreatmentCategory, TreatmentScope, TreatmentTemplate } from "@/types";
import { treatmentTemplatesApi } from "@/features/treatments/api/treatmentsApi";

const categories: TreatmentCategory[] = ["medical", "preventive", "cosmetic", "orthodontic", "surgical", "other", "visit"];
const scopes: TreatmentScope[] = ["tooth", "full_mouth"];

function TreatmentsPageContent() {
  const { t, formatCurrency, locale } = useLocale();
  const { toast } = useToast();
  const { filters, setFilter } = useTableFilters({
    search: "",
    category: "",
    scope: "",
    is_active: "",
    page: 1,
    per_page: 15,
  });

  const [templates, setTemplates] = useState<TreatmentTemplate[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorState, setErrorState] = useState<{ message: string; statusCode?: number } | null>(null);
  const [searchInput, setSearchInput] = useState(filters.search);

  const fetchTemplates = useCallback(async () => {
    setIsLoading(true);
    setErrorState(null);
    try {
      const result = await treatmentTemplatesApi.getTemplates({
        page: filters.page,
        per_page: filters.per_page,
        search: filters.search || undefined,
        category: filters.category || undefined,
        scope: filters.scope || undefined,
        active: filters.is_active ? filters.is_active === "true" : undefined,
      });
      setTemplates(result.items);
      setMeta(result.meta);
    } catch (err) {
      if (err instanceof ApiError) setErrorState({ message: err.message, statusCode: err.status });
      else setErrorState({ message: t("treatments.loadFailed", "Failed to load treatment templates") });
    } finally {
      setIsLoading(false);
    }
  }, [filters.page, filters.per_page, filters.search, filters.category, filters.scope, filters.is_active, t]);

  useEffect(() => setSearchInput(filters.search), [filters.search]);
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== filters.search) setFilter("search", searchInput);
    }, 300);
    return () => clearTimeout(timer);
  }, [filters.search, searchInput, setFilter]);
  useEffect(() => void fetchTemplates(), [fetchTemplates]);

  const columns: Column<TreatmentTemplate>[] = [
    {
      header: t("treatments.name", "Treatment"),
      cell: (item) => (
        <div className="flex flex-wrap items-center gap-2" dir={locale === "ar" ? "rtl" : "ltr"}>
          <span className="font-semibold text-gray-900 dark:text-white">
            {pickLocalizedTreatmentName(item, locale)}
          </span>
          {item.category !== "visit" && item.scope === "full_mouth" && (
            <Badge size="sm" color="info">
              {t("treatments.wholeMouth", "Whole mouth")}
            </Badge>
          )}
        </div>
      ),
    },
    {
      header: t("treatments.category", "Category"),
      cell: (item) => <Badge color="light">{t(`treatments.categories.${item.category}`, item.category)}</Badge>,
    },
    {
      header: t("treatments.scope", "Scope"),
      cell: (item) =>
        item.category === "visit" || item.scope === "quadrant" || item.scope === "arch" ? (
          <span className="text-gray-400">—</span>
        ) : (
          <Badge color="light">
            {item.scope === "full_mouth"
              ? t("treatments.wholeMouth", "Whole mouth")
              : t("services.appliesToTooth", "A specific tooth")}
          </Badge>
        ),
    },
    {
      header: t("treatments.durationShort", "Duration"),
      cell: (item) => `${item.estimated_duration_minutes} ${t("common.minutesShort", "min")}`,
    },
    {
      header: t("treatments.price", "Price"),
      cell: (item) => <span className="font-mono">{formatCurrency(item.default_price)}</span>,
    },
    {
      header: t("common.status", "Status"),
      cell: (item) => (
        <button
          type="button"
          className="inline-flex items-center gap-1"
          onClick={async () => {
            await treatmentTemplatesApi.toggleActive(item.id);
            toast.success(t("treatments.statusUpdated", "Status updated"));
            fetchTemplates();
          }}
        >
          <Badge color={item.is_active ? "success" : "error"}>
            {item.is_active ? t("common.active", "Active") : t("common.inactive", "Inactive")}
          </Badge>
        </button>
      ),
    },
    {
      header: t("common.actions", "Actions"),
      cell: (item) => (
        <Link href={`/treatments/${item.id}/edit`} className="text-brand-600 hover:underline">
          {t("common.edit", "Edit")}
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">{t("nav.treatments", "Services")}</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t("services.subtitle", "Define visit and clinical services with duration and default pricing.")}
          </p>
        </div>
        <Link
          href="/treatments/new"
          className="rounded-md bg-brand-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-600"
        >
          {t("services.createButton", "Add Service")}
        </Link>
      </div>

      <div className="grid gap-3 rounded-sm border border-gray-200 bg-white p-4 shadow-xs dark:border-gray-800 dark:bg-gray-900 sm:grid-cols-4">
        <input
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          placeholder={t("treatments.searchPlaceholder", "Search treatments...")}
          className="h-10 rounded-sm border border-gray-200 bg-gray-50 px-3 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
        />
        <select
          value={filters.category}
          onChange={(event) => setFilter("category", event.target.value)}
          className="h-10 rounded-sm border border-gray-200 bg-gray-50 px-3 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
        >
          <option value="">{t("treatments.allCategories", "All categories")}</option>
          {categories.map((category) => (
            <option key={category} value={category}>
              {t(`treatments.categories.${category}`, category)}
            </option>
          ))}
        </select>
        <select
          value={filters.scope}
          onChange={(event) => setFilter("scope", event.target.value)}
          className="h-10 rounded-sm border border-gray-200 bg-gray-50 px-3 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
        >
          <option value="">{t("treatments.allScopes", "All scopes")}</option>
          {scopes.map((scope) => (
            <option key={scope} value={scope}>
              {t(`treatments.scopes.${scope}`, scope.replaceAll("_", " "))}
            </option>
          ))}
        </select>
        <select
          value={filters.is_active}
          onChange={(event) => setFilter("is_active", event.target.value)}
          className="h-10 rounded-sm border border-gray-200 bg-gray-50 px-3 text-sm dark:border-gray-700 dark:bg-gray-800 dark:text-white"
        >
          <option value="">{t("common.all", "All")}</option>
          <option value="true">{t("common.active", "Active")}</option>
          <option value="false">{t("common.inactive", "Inactive")}</option>
        </select>
      </div>

      {errorState ? (
        <ErrorState message={errorState.message} statusCode={errorState.statusCode} onRetry={fetchTemplates} />
      ) : (
        <DataTable
          columns={columns}
          data={templates}
          meta={meta}
          isLoading={isLoading}
          onPageChange={(page) => setFilter("page", page)}
          onPerPageChange={(num) => setFilter("per_page", num)}
          emptyTitle={t("services.emptyTitle", "No services found")}
          emptyDescription={t("services.emptyDescription", "Create a service for booking visits or clinical work.")}
        />
      )}
    </div>
  );
}

export default function TreatmentsPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={8} columns={6} />}>
      <TreatmentsPageContent />
    </Suspense>
  );
}
