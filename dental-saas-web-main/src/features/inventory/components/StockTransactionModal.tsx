"use client";

import React, { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { InventoryItem, InventoryTransactionType } from "@/types";
import { CreateTransactionPayload, inventoryApi } from "../api/inventoryApi";

interface StockTransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: InventoryItem | null;
  onSuccess: () => void;
}

export const StockTransactionModal: React.FC<StockTransactionModalProps> = ({
  isOpen,
  onClose,
  item,
  onSuccess,
}) => {
  const { t } = useLocale();
  const { toast } = useToast();

  const [type, setType] = useState<InventoryTransactionType>("in");
  const [quantity, setQuantity] = useState<number | "">(1);
  const [reason, setReason] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  useEffect(() => {
    setType("in");
    setQuantity(1);
    setReason("");
    setGeneralError(null);
    setFieldErrors({});
  }, [item, isOpen]);

  if (!isOpen || !item) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError(null);
    setFieldErrors({});

    const numQty = Number(quantity);

    if (type === "out" && numQty > item.current_quantity) {
      setGeneralError(
        t(
          "inventory.insufficientStock",
          `Requested stock out quantity (${numQty} ${item.unit}) exceeds current available quantity (${item.current_quantity} ${item.unit}).`
        )
      );
      return;
    }

    const payload: CreateTransactionPayload = {
      type,
      quantity: numQty,
      reason: reason.trim() || null,
    };

    setIsSubmitting(true);

    try {
      await inventoryApi.createTransaction(item.id, payload);
      toast.success(
        type === "in"
          ? t("inventory.stockInSuccess", "Stock added successfully")
          : t("inventory.stockOutSuccess", "Stock adjustment recorded")
      );
      onSuccess();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setGeneralError(err.message);
        if (err.errors) {
          setFieldErrors(err.errors);
        }
      } else {
        setGeneralError(t("common.unexpectedError", "An unexpected error occurred. Please try again."));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      busy={isSubmitting}
      title={t("inventory.recordTransaction", "Record Stock Adjustment")}
      description={
        <>
          {item.name} | {t("inventory.currentStock", "Current Stock")}: {item.current_quantity} {item.unit}
        </>
      }
      className="max-w-md p-6"
    >
      <FormErrorAlert message={generalError} errors={fieldErrors} />

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Transaction Type Radio Buttons */}
        <FormField label={t("inventory.transactionType", "Transaction Type")} required>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setType("in")}
              className={`flex items-center justify-center gap-2 p-2.5 rounded-xl border text-sm font-semibold transition-all ${
                type === "in"
                  ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-500 ring-1 ring-emerald-500"
                  : "bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700"
              }`}
            >
              <span>➕ {t("inventory.stockIn", "Stock In (Add)")}</span>
            </button>
            <button
              type="button"
              onClick={() => setType("out")}
              className={`flex items-center justify-center gap-2 p-2.5 rounded-xl border text-sm font-semibold transition-all ${
                type === "out"
                  ? "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-500 ring-1 ring-rose-500"
                  : "bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700"
              }`}
            >
              <span>➖ {t("inventory.stockOut", "Stock Out (Use)")}</span>
            </button>
          </div>
        </FormField>

        {/* Quantity */}
        <FormField
          label={`${t("inventory.quantity", "Quantity")} (${item.unit})`}
          required
          error={fieldErrors.quantity}
        >
          <input
            type="number"
            required
            min={0.01}
            step="0.01"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value === "" ? "" : Number(e.target.value))}
            className="w-full h-10 px-3 py-2 text-sm font-mono font-bold rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-900 dark:text-white focus:border-brand-500 focus:outline-hidden"
          />
        </FormField>

        {/* Reason / Notes */}
        <FormField
          label={t("inventory.reason", "Reason / Notes (Optional)")}
          error={fieldErrors.reason}
        >
          <input
            type="text"
            maxLength={255}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={
              type === "in"
                ? t("inventory.stockInReasonPlaceholder", "e.g. Shipment received from supplier...")
                : t("inventory.stockOutReasonPlaceholder", "e.g. Dispensed for patient treatment...")
            }
            className="w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
          />
        </FormField>

        <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-100 dark:border-gray-800">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700 transition-colors"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className={`inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white rounded-lg disabled:opacity-50 shadow-theme-xs transition-colors ${
              type === "in" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-rose-600 hover:bg-rose-700"
            }`}
          >
            {isSubmitting && <ToothSpinner size={16} color="#ffffff" />}
            <span>{t("inventory.recordTransaction", "Record Transaction")}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
