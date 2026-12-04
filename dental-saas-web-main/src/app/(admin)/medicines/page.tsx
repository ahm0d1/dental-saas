"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { DataTable, Column } from "@/components/common/DataTable";
import { ErrorState } from "@/components/common/ErrorState";
import { TableSkeleton } from "@/components/common/LoadingSkeleton";
import { TableSearch } from "@/components/common/TableToolbar";
import Badge from "@/components/ui/badge/Badge";
import { useCan, useLocale, useTableFilters, useToast } from "@/hooks";
import { Medicine, PaginationMeta } from "@/types";
import { medicinesApi } from "@/features/medicines/api/medicinesApi";
import { MedicineFormModal } from "@/features/medicines/components/MedicineFormModal";
import { PencilIcon, TrashBinIcon, PlusIcon, SearchIcon } from "@/icons";
import { ApiError } from "@/lib/api";
import { useConfirm } from "@/components/ui/confirm-dialog";

type MedicineFilters = {
  search: string;
  is_active: boolean;
  page: number;
  per_page: number;
};

function displayOrDash(value: string | null | undefined) {
  if (!value) {
    return <span className="text-gray-400">—</span>;
  }
  return <span dir="auto">{value}</span>;
}

function MedicinesPageContent() {
  const { t } = useLocale();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const { toast } = useToast();
  const canManage = useCan("medicine:manage");

  const { filters, setFilter } = useTableFilters<MedicineFilters>({
    search: "",
    is_active: true,
    page: 1,
    per_page: 15,
  });

  const [items, setItems] = useState<Medicine[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorState, setErrorState] = useState<{ message: string; statusCode?: number } | null>(null);
  const [searchInput, setSearchInput] = useState(filters.search);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [selectedMedicine, setSelectedMedicine] = useState<Medicine | null>(null);

  const fetchItems = useCallback(async () => {
    setIsLoading(true);
    setErrorState(null);
    try {
      const result = await medicinesApi.getMedicines({
        page: filters.page,
        per_page: filters.per_page,
        search: filters.search.trim() || undefined,
        is_active: filters.is_active,
      });
      setItems(result.items);
      setMeta(result.meta);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setErrorState({ message: err.message, statusCode: err.status });
      } else {
        const msg = err instanceof Error ? err.message : t("medicines.loadError", "Failed to load medicines");
        setErrorState({ message: msg });
      }
    } finally {
      setIsLoading(false);
    }
  }, [filters.page, filters.per_page, filters.search, filters.is_active, t]);

  useEffect(() => {
    setSearchInput(filters.search);
  }, [filters.search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== filters.search) {
        setFilter("search", searchInput);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, filters.search, setFilter]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const handleOpenCreate = () => {
    setSelectedMedicine(null);
    setIsFormOpen(true);
  };

  const handleOpenEdit = (medicine: Medicine) => {
    setSelectedMedicine(medicine);
    setIsFormOpen(true);
  };

  const handleDeactivate = async (medicine: Medicine) => {
    const message = t("medicines.deactivateConfirm", `Deactivate "${medicine.name}"?`).replace(
      "{name}",
      medicine.name
    );
    if (!(await confirm({ title: message, confirmLabel: t("common.deactivate", "Deactivate") }))) return;

    try {
      await medicinesApi.deactivateMedicine(medicine.id);
      toast.success(t("medicines.deactivateSuccess", "Medicine deactivated"));
      fetchItems();
    } catch (err) {
      if (err instanceof ApiError) {
        toast.error(err.message);
      } else {
        toast.error(t("medicines.deactivateError", "Failed to deactivate medicine."));
      }
    }
  };

  const handleRestore = async (medicine: Medicine) => {
    try {
      await medicinesApi.restoreMedicine(medicine.id);
      toast.success(t("medicines.restoreSuccess", "Medicine restored"));
      fetchItems();
    } catch (err) {
      if (err instanceof ApiError) {
        toast.error(err.message);
      } else {
        toast.error(t("medicines.restoreError", "Failed to restore medicine."));
      }
    }
  };

  const columns: Column<Medicine>[] = [
    {
      header: t("medicines.name", "Name"),
      cell: (item) => (
        <span dir="auto" className="font-semibold text-gray-900 dark:text-white">
          {item.name}
        </span>
      ),
    },
    {
      header: t("medicines.defaultDose", "Default dose"),
      cell: (item) => displayOrDash(item.default_dose),
    },
    {
      header: t("medicines.defaultFrequency", "Default frequency"),
      cell: (item) => displayOrDash(item.default_frequency),
    },
    {
      header: t("medicines.defaultDuration", "Default duration"),
      cell: (item) => displayOrDash(item.default_duration),
    },
    {
      header: t("common.status", "Status"),
      cell: (item) => (
        <Badge color={item.is_active ? "success" : "light"}>
          {item.is_active ? t("common.active", "Active") : t("common.inactive", "Inactive")}
        </Badge>
      ),
    },
  ];

  if (canManage) {
    columns.push({
      header: t("common.actions", "Actions"),
      className: "text-end",
      cell: (item) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => handleOpenEdit(item)}
            className="p-2 text-gray-600 hover:text-brand-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-brand-400 dark:hover:bg-gray-800 rounded-lg transition-colors"
            title={t("common.edit", "Edit")}
            aria-label={t("common.edit", "Edit")}
          >
            <PencilIcon className="w-5 h-5 fill-current" />
          </button>
          {item.is_active ? (
            <button
              type="button"
              onClick={() => handleDeactivate(item)}
              className="p-2 text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors"
              title={t("medicines.deactivate", "Deactivate")}
              aria-label={t("medicines.deactivate", "Deactivate")}
            >
              <TrashBinIcon className="w-5 h-5 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleRestore(item)}
              className="px-2.5 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 rounded-lg transition-colors"
            >
              {t("medicines.restore", "Restore")}
            </button>
          )}
        </div>
      ),
    });
  }

  const emptyDescription = filters.search
    ? t("medicines.emptySearchDescription", "No medicines match this name.")
    : filters.is_active
      ? t("medicines.emptyDescription", "Add the medicines this clinic prescribes.")
      : t("medicines.emptyInactiveDescription", "No inactive medicines.");

  return (
    <div className="space-y-6">
      {confirmDialog}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            {t("nav.medicines", "Medicines")}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t("medicines.subtitle", "Clinic medicine library used when writing prescriptions.")}
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={handleOpenCreate}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-brand-500 rounded-md hover:bg-brand-600 shadow-theme-xs transition-colors"
          >
            <PlusIcon className="w-3 h-3 fill-current" />
            <span>{t("medicines.createButton", "Add medicine")}</span>
          </button>
        )}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <TableSearch
          value={searchInput}
          dir="auto"
          maxLength={100}
          onChange={setSearchInput}
          onClear={() => {
            setSearchInput("");
            setFilter("search", "");
          }}
          placeholder={t("medicines.searchPlaceholder", "Search by name")}
          icon={<SearchIcon className="w-4 h-4 fill-current" />}
        />

        <div className="flex items-center gap-2 p-1 rounded-md bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 w-fit">
          <button
            type="button"
            onClick={() => setFilter("is_active", true)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors ${
              filters.is_active
                ? "bg-brand-500 text-white shadow-xs"
                : "text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"
            }`}
          >
            {t("common.active", "Active")}
          </button>
          <button
            type="button"
            onClick={() => setFilter("is_active", false)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors ${
              !filters.is_active
                ? "bg-gray-800 text-white dark:bg-gray-200 dark:text-gray-900"
                : "text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"
            }`}
          >
            {t("common.inactive", "Inactive")}
          </button>
        </div>
      </div>

      {errorState && (
        <ErrorState message={errorState.message} statusCode={errorState.statusCode} onRetry={fetchItems} />
      )}

      {!errorState && (
        <DataTable
          columns={columns}
          data={items}
          meta={meta}
          isLoading={isLoading}
          onPageChange={(page) => setFilter("page", page)}
          onPerPageChange={(num) => setFilter("per_page", num)}
          emptyTitle={t("medicines.emptyTitle", "No medicines found")}
          emptyDescription={emptyDescription}
          emptyActionLabel={canManage ? t("medicines.createButton", "Add medicine") : undefined}
          onEmptyAction={canManage ? handleOpenCreate : undefined}
        />
      )}

      <MedicineFormModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        medicine={selectedMedicine}
        onSuccess={fetchItems}
      />
    </div>
  );
}

export default function MedicinesPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6">
          <TableSkeleton rows={8} columns={6} />
        </div>
      }
    >
      <MedicinesPageContent />
    </Suspense>
  );
}
