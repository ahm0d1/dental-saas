"use client";

import React, { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useEnumLabels, useLocale, useToast } from "@/hooks";
import { useCashOutCheck } from "@/features/treasury/hooks/useCashOutCheck";
import { ApiError } from "@/lib/api";
import { ExpenseCategory, NEW_ENTRY_PAYMENT_METHODS, PaymentMethod } from "@/types";
import { expenseApi } from "../api/expenseApi";
import { EXPENSE_CATEGORY_OPTIONS } from "../expenseCategories";
import { SelectMenu } from "@/components/form/SelectMenu";

interface ExpenseFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const ExpenseFormModal: React.FC<ExpenseFormModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { t } = useLocale();
  const { toast } = useToast();
  const { getOptions } = useEnumLabels();
  const methodOptions = getOptions("paymentMethod", NEW_ENTRY_PAYMENT_METHODS);
  const { check: confirmCashOut, dialog: cashOutDialog } = useCashOutCheck(isOpen);

  const [category, setCategory] = useState<ExpenseCategory>("electricity");
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState<number | "">("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [notes, setNotes] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const idempotencyKey = useRef(crypto.randomUUID());

  useEffect(() => {
    if (!isOpen) return;
    idempotencyKey.current = crypto.randomUUID();
  }, [isOpen]);

  const handleReset = () => {
    setCategory("electricity");
    setTitle("");
    setAmount("");
    setMethod("cash");
    setNotes("");
    setGeneralError(null);
    setFieldErrors({});
  };

  const handleClose = () => {
    handleReset();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setGeneralError(null);
    setFieldErrors({});

    if (amount === "" || !Number.isInteger(Number(amount)) || Number(amount) < 1) {
      setFieldErrors((prev) => ({
        ...prev,
        amount: [t("expenses.invalidAmount", "Enter a whole amount of at least 1.")],
      }));
      return;
    }
    if (method === "cash" && !(await confirmCashOut(String(amount)))) return;

    setIsSubmitting(true);

    try {
      await expenseApi.createExpense({
        category,
        title: title.trim() || undefined,
        amount: Number(amount),
        method,
        notes: notes.trim() || undefined,
      }, idempotencyKey.current);

      toast.success(t("expenses.createdSuccess", "Expense recorded successfully."));

      handleClose();
      onSuccess();
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setGeneralError(err.message);
        if (err.errors) {
          setFieldErrors(err.errors);
        }
        if (err.status === 409) {
          onSuccess();
        } else if (err.errors?.idempotency_key) {
          idempotencyKey.current = crypto.randomUUID();
        }
      } else {
        setGeneralError(
          err instanceof Error ? err.message : t("expenses.failedSave", "Failed to record expense.")
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      busy={isSubmitting}
      title={t("expenses.recordTitle", "Record Clinic Bill / Expense")}
      description={t("expenses.recordSubtitle", "Log utility bills, internet, rent, or other operational costs.")}
      className="max-w-lg p-6"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {generalError && <FormErrorAlert message={generalError} />}

        {/* Category */}
        <FormField
          label={t("expenses.category", "Expense Category")}
          error={fieldErrors.category?.[0]}
          required
        >
          <SelectMenu
            aria-label={t("expenses.category", "Expense Category")}
            value={category}
            onChange={(next) => setCategory(next as ExpenseCategory)}
            disabled={isSubmitting}
            options={EXPENSE_CATEGORY_OPTIONS.map((option) => ({
              value: option.value,
              label: `${option.icon} ${t(`expenses.categories.${option.value}`, option.value)}`,
            }))}
          />
        </FormField>

        {/* Expense Title */}
        <FormField
          label={t("expenses.title", "Expense Title / Description")}
          error={fieldErrors.title?.[0]}
        >
          <input
            type="text"
            placeholder={t("expenses.titlePlaceholder", "e.g. September Electricity Bill")}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={isSubmitting}
            className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-xs bg-white text-gray-900 focus:outline-hidden focus:ring-2 focus:ring-brand-500 dark:bg-gray-800 dark:border-gray-700 dark:text-white"
          />
        </FormField>

        <FormField
          label={t("expenses.amount", "Amount")}
          error={fieldErrors.amount?.[0]}
          required
        >
          <input
            type="number"
            inputMode="numeric"
            step={1}
            min={1}
            placeholder="0"
            value={amount}
            onKeyDown={(event) => {
              if ([".", ",", "e", "E", "+", "-"].includes(event.key)) {
                event.preventDefault();
              }
            }}
            onChange={(event) => {
              const digits = event.target.value.replace(/\D/g, "");
              setAmount(digits === "" ? "" : Number(digits));
            }}
            disabled={isSubmitting}
            className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-xs bg-white text-gray-900 focus:outline-hidden focus:ring-2 focus:ring-brand-500 dark:bg-gray-800 dark:border-gray-700 dark:text-white"
          />
        </FormField>

        <FormField
          label={t("payments.method", "Payment Method")}
          error={fieldErrors.method?.[0]}
          required
        >
          <SelectMenu
            aria-label={t("payments.method", "Payment Method")}
            value={method}
            onChange={(next) => setMethod(next as PaymentMethod)}
            disabled={isSubmitting}
            options={methodOptions.map((option) => ({ value: option.value, label: option.label }))}
          />
        </FormField>

        {/* Notes */}
        <FormField label={t("expenses.notes", "Notes / Remarks (Optional)")} error={fieldErrors.notes?.[0]}>
          <textarea
            rows={2}
            placeholder={t("expenses.notesPlaceholder", "Additional payment details or invoice numbers...")}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            disabled={isSubmitting}
            className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-xs bg-white text-gray-900 focus:outline-hidden focus:ring-2 focus:ring-brand-500 dark:bg-gray-800 dark:border-gray-700 dark:text-white"
          />
        </FormField>

        {/* Buttons */}
        <div className="flex justify-end gap-3 pt-4 border-t border-gray-100 dark:border-gray-800">
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700 dark:hover:bg-gray-700"
          >
            {t("common.cancel", "Cancel")}
          </button>

          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-brand-600 border border-transparent rounded-md shadow-xs hover:bg-brand-700 focus:outline-hidden focus:ring-2 focus:ring-brand-500 disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <span className="me-2 inline-flex"><ToothSpinner size={16} /></span>
                {t("common.saving", "Saving...")}
              </>
            ) : (
              t("expenses.saveExpense", "Save Expense")
            )}
          </button>
        </div>
      </form>
      {cashOutDialog}
    </Modal>
  );
};
