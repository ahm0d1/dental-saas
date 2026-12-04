"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { DataTable, Column } from "@/components/common/DataTable";
import { ErrorState } from "@/components/common/ErrorState";
import Badge from "@/components/ui/badge/Badge";
import { useLocale } from "@/hooks";
import { InventoryItem, InventoryTransaction, PaginationMeta } from "@/types";
import { inventoryApi } from "../api/inventoryApi";

interface TransactionHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: InventoryItem | null;
}

export const TransactionHistoryModal: React.FC<TransactionHistoryModalProps> = ({
  isOpen,
  onClose,
  item,
}) => {
  const { t, formatDateTime } = useLocale();

  const [transactions, setTransactions] = useState<InventoryTransaction[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [currentPage, setCurrentPage] = useState(1);
  const [perPage, setPerPage] = useState(10);

  const fetchTransactions = useCallback(async () => {
    if (!item) return;
    setIsLoading(true);
    setError(null);
    try {
      const result = await inventoryApi.getTransactions(item.id, {
        page: currentPage,
        per_page: perPage,
      });
      setTransactions(result.items);
      setMeta(result.meta);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load item transactions";
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }, [item, currentPage, perPage]);

  useEffect(() => {
    if (isOpen && item) {
      fetchTransactions();
    } else {
      setTransactions([]);
    }
  }, [isOpen, item, fetchTransactions]);

  if (!isOpen || !item) return null;

  const columns: Column<InventoryTransaction>[] = [
    {
      header: t("common.date", "Date & Time"),
      cell: (tx) => formatDateTime(tx.created_at),
    },
    {
      header: t("inventory.type", "Type"),
      cell: (tx) => (
        <Badge color={tx.type === "in" ? "success" : "error"}>
          {tx.type === "in" ? `➕ ${t("inventory.stockIn", "Stock In")}` : `➖ ${t("inventory.stockOut", "Stock Out")}`}
        </Badge>
      ),
    },
    {
      header: t("inventory.quantity", "Quantity"),
      cell: (tx) => (
        <span className="font-mono font-bold text-gray-900 dark:text-white">
          {tx.type === "in" ? "+" : "-"}{tx.quantity} {item.unit}
        </span>
      ),
    },
    {
      header: t("inventory.performedBy", "Performed By"),
      cell: (tx) => tx.performed_by?.name || "—",
    },
    {
      header: t("inventory.reason", "Reason"),
      cell: (tx) => (
        <span className="truncate max-w-xs block text-xs text-gray-600 dark:text-gray-400">
          {tx.reason || "—"}
        </span>
      ),
    },
  ];

  return (
    <Modal isOpen={isOpen} onClose={onClose} className="max-w-3xl p-6">
      <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 pb-4 mb-4">
        <div>
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white">
            {item.name} — {t("inventory.transactionHistoryTitle", "Stock Transaction Audit Log")}
          </h3>
          <p className="text-xs text-gray-500">
            {t("inventory.currentStock", "Current Quantity")}: <strong>{item.current_quantity} {item.unit}</strong>
          </p>
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={fetchTransactions} />}

      {!error && (
        <DataTable
          columns={columns}
          data={transactions}
          meta={meta}
          isLoading={isLoading}
          onPageChange={(page) => setCurrentPage(page)}
          onPerPageChange={(num) => {
            setPerPage(num);
            setCurrentPage(1);
          }}
          emptyTitle={t("inventory.emptyTransactionsTitle", "No transactions recorded")}
          emptyDescription={t("inventory.emptyTransactionsDescription", "Stock adjustments will appear here when stock is received or dispensed.")}
        />
      )}

      <div className="flex justify-end pt-4 border-t border-gray-100 dark:border-gray-800 mt-4">
        <button
          onClick={onClose}
          className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700 transition-colors"
        >
          {t("common.close", "Close")}
        </button>
      </div>
    </Modal>
  );
};
