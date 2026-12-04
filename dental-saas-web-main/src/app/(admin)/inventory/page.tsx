"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { DataTable, Column } from "@/components/common/DataTable";
import { ErrorState } from "@/components/common/ErrorState";
import { TableSkeleton } from "@/components/common/LoadingSkeleton";
import Badge from "@/components/ui/badge/Badge";
import { useLocale, usePermissions, useTableFilters, useToast } from "@/hooks";
import { InventoryItem, InventoryListStatus, PaginationMeta } from "@/types";
import { inventoryApi } from "@/features/inventory/api/inventoryApi";
import { InventoryFormModal } from "@/features/inventory/components/InventoryFormModal";
import { StockTransactionModal } from "@/features/inventory/components/StockTransactionModal";
import { TransactionHistoryModal } from "@/features/inventory/components/TransactionHistoryModal";
import { InventoryExpiryFilter } from "@/features/inventory/api/inventoryApi";
import { expiryBadgeKind } from "@/features/inventory/utils/inventoryExpiryLabels";
import {
  inventoryFiltersConflict,
  patchInventoryFilters,
  reconcileInventoryFilters,
} from "@/features/inventory/utils/inventoryFilterRules";
import { PencilIcon, TrashBinIcon, PlusIcon, AlertIcon, TimeIcon } from "@/icons";
import { ApiError } from "@/lib/api";
import { useConfirm } from "@/components/ui/confirm-dialog";

type InventoryFilters = {
  status: InventoryListStatus;
  low_stock: boolean;
  expiry: InventoryExpiryFilter | "";
  page: number;
  per_page: number;
};

function InventoryPageContent() {
  const { t, formatNumber, formatCurrency } = useLocale();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const { toast } = useToast();
  const { canManageInventory, canTransactInventory, canRestoreInventory } = usePermissions();

  const { filters, setFilter, setFilters } = useTableFilters<InventoryFilters>({
    status: "active",
    low_stock: false,
    expiry: "",
    page: 1,
    per_page: 15,
  });

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorState, setErrorState] = useState<{ message: string; statusCode?: number } | null>(null);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isTransactionOpen, setIsTransactionOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);

  const listStatus: InventoryListStatus = canRestoreInventory ? filters.status : "active";

  const reconciledListFilters = reconcileInventoryFilters({
    status: listStatus,
    low_stock: filters.low_stock,
    expiry: filters.expiry,
  });

  useEffect(() => {
    if (
      inventoryFiltersConflict({
        status: listStatus,
        low_stock: filters.low_stock,
        expiry: filters.expiry,
      })
    ) {
      setFilters(
        patchInventoryFilters(
          { status: filters.status, low_stock: filters.low_stock, expiry: filters.expiry },
          filters.low_stock ? { low_stock: true } : { expiry: filters.expiry || "alert" }
        )
      );
    }
  }, [filters.expiry, filters.low_stock, filters.status, listStatus, setFilters]);

  const applyListFilters = (
    patch: Partial<Pick<InventoryFilters, "status" | "low_stock" | "expiry">>
  ) => {
    setFilters(
      patchInventoryFilters(
        { status: filters.status, low_stock: filters.low_stock, expiry: filters.expiry },
        patch
      )
    );
  };

  const fetchItems = useCallback(async () => {
    setIsLoading(true);
    setErrorState(null);
    try {
      const result = await inventoryApi.getInventoryItems({
        page: filters.page,
        per_page: filters.per_page,
        low_stock: reconciledListFilters.low_stock ? 1 : undefined,
        expiry: reconciledListFilters.expiry || undefined,
        ...(reconciledListFilters.status !== "active"
          ? { status: reconciledListFilters.status }
          : {}),
      });
      setItems(result.items);
      setMeta(result.meta);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setErrorState({ message: err.message, statusCode: err.status });
      } else {
        const msg = err instanceof Error ? err.message : "Failed to load inventory items";
        setErrorState({ message: msg });
      }
    } finally {
      setIsLoading(false);
    }
  }, [
    filters.page,
    filters.per_page,
    reconciledListFilters.low_stock,
    reconciledListFilters.expiry,
    reconciledListFilters.status,
  ]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const handleOpenCreate = () => {
    setSelectedItem(null);
    setIsFormOpen(true);
  };

  const handleOpenEdit = (item: InventoryItem) => {
    setSelectedItem(item);
    setIsFormOpen(true);
  };

  const handleOpenTransaction = (item: InventoryItem) => {
    setSelectedItem(item);
    setIsTransactionOpen(true);
  };

  const handleOpenHistory = (item: InventoryItem) => {
    setSelectedItem(item);
    setIsHistoryOpen(true);
  };

  const handleDeactivate = async (item: InventoryItem) => {
    const ok = await confirm({
      title: t("inventory.deactivateConfirmItem", `Deactivate "${item.name}"?`).replace("{name}", item.name),
      confirmLabel: t("common.deactivate", "Deactivate"),
    });
    if (!ok) return;

    try {
      await inventoryApi.deactivateInventoryItem(item.id);
      toast.success(t("inventory.deactivateSuccess", "Item deactivated successfully"));
      fetchItems();
    } catch (err) {
      if (err instanceof ApiError) {
        toast.error(err.message);
      } else {
        toast.error(t("inventory.deactivateError", "Failed to deactivate item."));
      }
    }
  };

  const handleRestore = async (item: InventoryItem) => {
    try {
      await inventoryApi.restoreInventoryItem(item.id);
      toast.success(t("inventory.restoreSuccess", "Item restored successfully"));
      fetchItems();
    } catch (err) {
      if (err instanceof ApiError) {
        toast.error(err.message);
      } else {
        toast.error(t("inventory.restoreError", "Failed to restore item."));
      }
    }
  };

  const lowStockCount = items.filter((i) => i.is_low_stock && i.is_active).length;
  const showInactiveList =
    reconciledListFilters.status === "inactive" || reconciledListFilters.status === "all";
  const alertFilterActive = filters.low_stock || Boolean(filters.expiry);
  const statusFilterDisabled = alertFilterActive;
  const lowStockFilterDisabled = reconciledListFilters.status !== "active" || Boolean(filters.expiry);
  const expiryFilterDisabled = reconciledListFilters.status !== "active" || filters.low_stock;

  const columns: Column<InventoryItem>[] = [
    {
      header: t("inventory.name", "Item Name"),
      cell: (item) => (
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-gray-900 dark:text-white">{item.name}</span>
            {!item.is_active && (
              <Badge color="light">{t("inventory.deactivatedBadge", "Deactivated")}</Badge>
            )}
            {item.is_active && item.is_low_stock && (
              <Badge color="warning">
                <AlertIcon className="w-6 h-6 text-amber-500 shrink-0" />
                {t("inventory.lowStockBadge", "Low Stock")}
              </Badge>
            )}
          </div>
          {item.supplier && (
            <span className="text-xs text-gray-500 dark:text-gray-400">
              {t("inventory.supplier", "Supplier")}: {item.supplier}
            </span>
          )}
        </div>
      ),
    },
    {
      header: t("inventory.costPrice", "Cost Price"),
      cell: (item) => (
        <span className="font-mono text-gray-800 dark:text-gray-200">
          {formatCurrency(item.cost_price ?? 0)}
        </span>
      ),
    },
    {
      header: t("inventory.expiryDate", "Expiry"),
      cell: (item) => {
        if (!item.expiry_date) {
          return <span className="text-gray-400">—</span>;
        }
        const badge = expiryBadgeKind(item);
        return (
          <span
            className={
              badge === "expired"
                ? "text-rose-600 dark:text-rose-400 font-medium"
                : badge === "soon"
                  ? "text-amber-700 dark:text-amber-400 font-medium"
                  : "text-gray-700 dark:text-gray-300"
            }
          >
            {item.expiry_date}
          </span>
        );
      },
    },
    {
      header: t("inventory.unit", "Unit"),
      cell: (item) => (
        <span className="text-gray-600 dark:text-gray-400 capitalize">{item.unit}</span>
      ),
    },
    {
      header: t("inventory.currentStock", "Current Stock"),
      cell: (item) => {
        const isLow = item.is_low_stock && item.is_active;
        return (
          <span
            className={`font-mono font-bold ${
              isLow ? "text-rose-600 dark:text-rose-400" : "text-gray-900 dark:text-white"
            }`}
          >
            {formatNumber(item.current_quantity)} {item.unit}
          </span>
        );
      },
    },
    {
      header: t("inventory.minThreshold", "Min Threshold"),
      cell: (item) => (
        <span className="font-mono text-gray-500">
          {item.minimum_threshold != null
            ? `${formatNumber(item.minimum_threshold)} ${item.unit}`
            : "—"}
        </span>
      ),
    },
    {
      header: t("common.actions", "Actions"),
      className: "text-end",
      cell: (item) => (
        <div className="flex items-center justify-end gap-1.5">
          {canTransactInventory && item.is_active && (
            <button
              onClick={() => handleOpenTransaction(item)}
              className="p-2 text-brand-600 rounded-lg hover:bg-brand-100 dark:text-brand-400 transition-colors"
              title={t("inventory.adjustStock", "Adjust Stock (In/Out)")}
              aria-label={t("inventory.adjustStock", "Adjust Stock (In/Out)")}
            >
              <PlusIcon className="w-3 h-3 fill-current" />
            </button>
          )}

          <button
            onClick={() => handleOpenHistory(item)}
            className="p-2 text-gray-600 hover:text-brand-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-brand-400 dark:hover:bg-gray-800 rounded-lg transition-colors"
            title={t("inventory.viewHistory", "View Stock Movements")}
            aria-label={t("inventory.viewHistory", "View Stock Movements")}
          >
            <TimeIcon className="w-5 h-5 fill-current" />
          </button>

          {canManageInventory && item.is_active && (
            <>
              <button
                onClick={() => handleOpenEdit(item)}
                className="p-2 text-gray-600 hover:text-brand-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-brand-400 dark:hover:bg-gray-800 rounded-lg transition-colors"
                title={t("common.edit", "Edit Item")}
                aria-label={t("common.edit", "Edit Item")}
              >
                <PencilIcon className="w-5 h-5 fill-current" />
              </button>
              <button
                onClick={() => handleDeactivate(item)}
                className="p-2 text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors"
                title={t("inventory.deactivate", "Deactivate Item")}
                aria-label={t("inventory.deactivate", "Deactivate Item")}
              >
                <TrashBinIcon className="w-5 h-5 fill-current" />
              </button>
            </>
          )}

          {canRestoreInventory && !item.is_active && (
            <button
              onClick={() => handleRestore(item)}
              className="px-2.5 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 rounded-lg transition-colors"
            >
              {t("inventory.restore", "Restore")}
            </button>
          )}
        </div>
      ),
    },
  ];

  const emptyDescription = filters.expiry
    ? t("inventory.emptyExpiryDescription", "No active in-stock items are expired or expiring within the alert window.")
    : filters.low_stock
    ? t("inventory.emptyLowStockDescription", "No items are currently below their minimum threshold.")
    : showInactiveList && listStatus === "inactive"
      ? t("inventory.emptyInactiveDescription", "No deactivated items. Active items are hidden from this view.")
      : t("inventory.emptyDescription", "Keep track of clinic dental supplies and materials by adding your first inventory item.");

  return (
    <div className="space-y-6">
      {confirmDialog}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            {t("nav.inventory", "Clinic Inventory Management")}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t("inventory.subtitle", "Track dental supplies, stock levels, minimum thresholds, and stock movements.")}
          </p>
        </div>

        {canManageInventory && (
          <button
            onClick={handleOpenCreate}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-brand-500 rounded-md hover:bg-brand-600 shadow-theme-xs transition-colors"
          >
            <PlusIcon className="w-3 h-3 fill-current" />
            <span>{t("inventory.createButton", "Add Inventory Item")}</span>
          </button>
        )}
      </div>

      {lowStockCount > 0 &&
        reconciledListFilters.status === "active" &&
        !filters.low_stock &&
        !filters.expiry && (
        <div className="flex items-center gap-3 p-4 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-sm">
          <AlertIcon className="w-6 h-6 fill-current text-amber-500 shrink-0" />
          <div>
            <strong>
              {lowStockCount}{" "}
              {t("inventory.lowStockWarningTitle", "item(s) are running low on stock!")}
            </strong>
            <p className="text-xs opacity-90">
              {t(
                "inventory.lowStockWarningSubtitle",
                "Please review stock levels below and restock necessary dental supplies."
              )}
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 p-2 rounded-md bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 w-fit">
        <button
          type="button"
          onClick={() => applyListFilters({ low_stock: false, expiry: "" })}
          className={`px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors ${
            !filters.low_stock && !filters.expiry
              ? "bg-brand-500 text-white shadow-xs"
              : "text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"
          }`}
        >
          {t("inventory.allActive", "All Active Items")}
        </button>

        <button
          type="button"
          disabled={lowStockFilterDisabled}
          onClick={() => applyListFilters({ low_stock: true })}
          className={`px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed ${
            filters.low_stock
              ? "bg-amber-500 text-white shadow-xs"
              : "text-amber-600 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/30"
          }`}
        >
          <span className="flex items-center gap-2">
            <AlertIcon className="w-6 h-6 text-amber-500 shrink-0" />
            {t("inventory.lowStockFilter", "Low Stock Alert")}
          </span>
        </button>

        <button
          type="button"
          disabled={expiryFilterDisabled}
          onClick={() =>
            applyListFilters({
              expiry: filters.expiry === "alert" ? "" : "alert",
              low_stock: false,
            })
          }
          className={`px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed ${
            filters.expiry === "alert"
              ? "bg-amber-600 text-white shadow-xs"
              : "text-amber-700 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-950/30"
          }`}
        >
          <span className="flex items-center gap-2">
            <AlertIcon className="w-6 h-6 shrink-0" />
            {t("inventory.expiryFilter", "Expiring soon")}
          </span>
        </button>

        {canRestoreInventory && (
          <>
            <span className="w-px h-6 bg-gray-200 dark:bg-gray-700 mx-1" aria-hidden />
            {(["active", "inactive", "all"] as InventoryListStatus[]).map((status) => (
              <button
                key={status}
                type="button"
                disabled={statusFilterDisabled && status !== "active"}
                onClick={() => applyListFilters({ status })}
                className={`px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                  reconciledListFilters.status === status && !alertFilterActive
                    ? "bg-gray-800 text-white dark:bg-gray-200 dark:text-gray-900"
                    : "text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"
                }`}
              >
                {t(`inventory.statusFilter.${status}`, status)}
              </button>
            ))}
          </>
        )}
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
          emptyTitle={t("inventory.emptyTitle", "No inventory items found")}
          emptyDescription={emptyDescription}
          emptyActionLabel={canManageInventory ? t("inventory.createButton", "Add Inventory Item") : undefined}
          onEmptyAction={canManageInventory ? handleOpenCreate : undefined}
        />
      )}

      <InventoryFormModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        item={selectedItem}
        onSuccess={fetchItems}
      />

      <StockTransactionModal
        isOpen={isTransactionOpen}
        onClose={() => setIsTransactionOpen(false)}
        item={selectedItem}
        onSuccess={fetchItems}
      />

      <TransactionHistoryModal
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        item={selectedItem}
      />
    </div>
  );
}

export default function InventoryPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6">
          <TableSkeleton rows={8} columns={6} />
        </div>
      }
    >
      <InventoryPageContent />
    </Suspense>
  );
}
