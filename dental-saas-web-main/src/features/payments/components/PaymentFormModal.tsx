"use client";

import React, { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useCan, useEnumLabels, useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { Invoice, InvoiceListItem, Payment, PaymentMethod, entryPaymentMethods } from "@/types";
import { CreatePaymentPayload, paymentsApi } from "../api/paymentsApi";
import { MoneyAmountInput } from "./MoneyAmountInput";
import { snapMoneyAmount } from "../utils/moneyInput";
import { SelectMenu } from "@/components/form/SelectMenu";

interface PaymentFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  invoice: Invoice | InvoiceListItem | null;
  onSuccess: () => void;
  /** Present only when this modal is editing a payment. "other" stays available only if that payment already uses it. */
  payment?: Pick<Payment, "method"> | null;
}

/** Money math in whole piasters so 0.1 + 0.2 style float drift never blocks a valid payment. */
const toCents = (value: number): number => Math.round((Number(value) || 0) * 100);
const fromCents = (cents: number): number => cents / 100;

export const PaymentFormModal: React.FC<PaymentFormModalProps> = ({
  isOpen,
  onClose,
  invoice,
  onSuccess,
  payment = null,
}) => {
  const { t, formatCurrency } = useLocale();
  const { toast } = useToast();
  const { getOptions } = useEnumLabels();
  const canDeduct = useCan("payment:deduct");

  const methodOptions = getOptions("paymentMethod", entryPaymentMethods(payment?.method));

  const [amount, setAmount] = useState(0);
  // While false, the amount follows "remaining - deduct" on its own.
  const [amountTouched, setAmountTouched] = useState(false);
  const [deductAmount, setDeductAmount] = useState(0);
  const [deductReason, setDeductReason] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [notes, setNotes] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const idempotencyKey = useRef(crypto.randomUUID());

  useEffect(() => {
    if (!invoice) return;
    const remainingBalance = Math.max(0, Number(invoice.remaining_amount) || 0);
    setAmount(remainingBalance > 0 ? snapMoneyAmount(remainingBalance) : 0);
    setAmountTouched(false);
    setDeductAmount(0);
    setDeductReason("");
    const current = payment?.method;
    const allowed = entryPaymentMethods(current);
    setMethod(current && allowed.includes(current) ? current : "cash");
    setNotes("");
  }, [invoice, isOpen, payment?.method]);

  useEffect(() => {
    if (!isOpen) return;
    idempotencyKey.current = crypto.randomUUID();
    setGeneralError(null);
    setFieldErrors({});
  }, [isOpen]);

  if (!isOpen || !invoice) return null;

  const remainingCents = Math.max(0, toCents(Number(invoice.remaining_amount) || 0));
  const remaining = fromCents(remainingCents);
  const deductCents = canDeduct ? toCents(deductAmount) : 0;
  const amountCents = toCents(amount);
  const maxAmountCents = Math.max(0, remainingCents - deductCents);
  const maxAmount = fromCents(maxAmountCents);
  const remainingAfter = fromCents(remainingCents - amountCents - deductCents);

  const isOverMax = amountCents > maxAmountCents;
  const isEmpty = amountCents + deductCents <= 0;
  const isDeductOnly = amountCents === 0 && deductCents > 0;

  const handleAmountChange = (value: number) => {
    setAmountTouched(true);
    setAmount(value);
  };

  const handleDeductChange = (value: number) => {
    const nextCents = Math.min(toCents(value), remainingCents);
    setDeductAmount(fromCents(nextCents));
    if (!amountTouched) {
      setAmount(fromCents(Math.max(0, remainingCents - nextCents)));
    }
  };

  const fillRemaining = () => {
    setAmount(maxAmount);
    setAmountTouched(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setGeneralError(null);
    setFieldErrors({});

    if (isEmpty) {
      setGeneralError(t("payments.amountOrDeductRequired", "Enter a payment amount or a deduct amount."));
      return;
    }
    if (deductCents > 0 && !deductReason.trim()) {
      setFieldErrors({
        deduct_reason: [t("payments.deductReasonRequired", "A deduct reason is required when deducting.")],
      });
      return;
    }
    if (isOverMax) return;

    const payload: CreatePaymentPayload = {
      amount: fromCents(amountCents),
      deduct_amount: fromCents(deductCents),
      deduct_reason: deductCents > 0 ? deductReason.trim() : null,
      method,
      notes: notes.trim() || null,
    };

    setIsSubmitting(true);

    try {
      await paymentsApi.createPayment(invoice.id, payload, idempotencyKey.current);
      toast.success(t("payments.createSuccess", "Payment recorded successfully"));
      onSuccess();
      onClose();
    } catch (err) {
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
        setGeneralError(t("common.unexpectedError", "An unexpected error occurred. Please try again."));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const amountError = isOverMax
    ? t("payments.amountOverMax", "The most you can enter is {max}.").replace("{max}", formatCurrency(maxAmount))
    : fieldErrors.amount;

  const amountHint =
    deductCents > 0
      ? `${t("payments.amountAfterDeductHint", "Due after deduct")}: ${formatCurrency(maxAmount)}`
      : `${t("payments.maxAmountHint", "Remaining invoice balance")}: ${formatCurrency(remaining)}`;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      busy={isSubmitting}
      title={t("payments.createTitle", "Record Payment")}
      description={
        <>
          {t("invoices.invoiceId", "Invoice ID")} #{invoice.id.slice(0, 8)} |{" "}
          {t("invoices.remainingAmount", "Remaining Balance")}: {formatCurrency(remaining)}
        </>
      }
      className="max-w-md p-6"
    >
      <FormErrorAlert message={generalError} errors={fieldErrors} />

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Payment Amount */}
        <FormField label={t("payments.amount", "Payment Amount")} required error={amountError} hint={amountHint}>
          <MoneyAmountInput
            required
            min={0}
            value={amount}
            onChange={handleAmountChange}
            placeholder="0"
            ariaLabel={t("payments.amount", "Payment Amount")}
            className={`w-full h-10 px-3 py-2 text-sm font-mono font-bold rounded-lg border bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:outline-hidden ${
              isOverMax
                ? "border-rose-400 focus:border-rose-500 dark:border-rose-500"
                : "border-gray-200 dark:border-gray-800 focus:border-brand-500"
            }`}
          />
          {amountCents !== maxAmountCents && maxAmountCents > 0 && (
            <button
              type="button"
              onClick={fillRemaining}
              className="self-start text-xs font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400"
            >
              {t("payments.payRemaining", "Pay the rest ({amount})").replace("{amount}", formatCurrency(maxAmount))}
            </button>
          )}
        </FormField>

        {canDeduct && (
          <>
            <FormField
              label={t("payments.deductAmount", "Deduct amount")}
              error={fieldErrors.deduct_amount}
              hint={t("payments.deductMaxHint", "Up to {max}").replace("{max}", formatCurrency(remaining))}
            >
              <MoneyAmountInput
                min={0}
                value={deductAmount}
                onChange={handleDeductChange}
                placeholder="0"
                ariaLabel={t("payments.deductAmount", "Deduct amount")}
                className="w-full h-10 px-3 py-2 text-sm font-mono rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-900 dark:text-white focus:border-brand-500 focus:outline-hidden"
              />
            </FormField>

            <FormField
              label={t("payments.deductReason", "Deduct Reason")}
              required={deductCents > 0}
              error={fieldErrors.deduct_reason}
            >
              <input
                type="text"
                maxLength={500}
                value={deductReason}
                onChange={(e) => setDeductReason(e.target.value)}
                aria-label={t("payments.deductReason", "Deduct Reason")}
                placeholder={t("payments.deductReasonPlaceholder", "Why this amount is being deducted...")}
                className="w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
              />
            </FormField>
          </>
        )}

        {/* Payment Method */}
        <FormField
          label={t("payments.method", "Payment Method")}
          required
          error={fieldErrors.method}
        >
          <SelectMenu
            aria-label={t("payments.method", "Payment Method")}
            value={method}
            onChange={(next) => setMethod(next as PaymentMethod)}
            options={methodOptions.map((opt) => ({ value: opt.value, label: opt.label }))}
          />
        </FormField>

        {/* Notes */}
        <FormField
          label={t("payments.notes", "Payment Notes / Reference")}
          error={fieldErrors.notes}
        >
          <textarea
            rows={2}
            maxLength={500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t("payments.notesPlaceholder", "Transaction ID, check number, or payment reference...")}
            className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
          />
        </FormField>

        {/* Live summary */}
        <dl
          data-testid="payment-summary"
          className="space-y-1 rounded-lg bg-gray-50 dark:bg-white/[0.03] p-3 text-xs text-gray-600 dark:text-gray-400"
        >
          <div className="flex justify-between">
            <dt>{t("payments.summaryRemaining", "Remaining on invoice")}</dt>
            <dd className="font-mono">{formatCurrency(remaining)}</dd>
          </div>
          {deductCents > 0 && (
            <div className="flex justify-between">
              <dt>{t("payments.summaryDeduct", "Deduct")}</dt>
              <dd className="font-mono">- {formatCurrency(fromCents(deductCents))}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt>{t("payments.summaryPaying", "Paying now")}</dt>
            <dd className="font-mono">{formatCurrency(fromCents(amountCents))}</dd>
          </div>
          <div className="flex justify-between border-t border-gray-200 dark:border-gray-700 pt-1 font-semibold text-gray-800 dark:text-white">
            <dt>{t("payments.summaryRemainingAfter", "Remaining after this")}</dt>
            <dd
              data-testid="payment-remaining-after"
              className={`font-mono ${remainingAfter < 0 ? "text-rose-600 dark:text-rose-400" : ""}`}
            >
              {formatCurrency(remainingAfter)}
            </dd>
          </div>
        </dl>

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
            disabled={isSubmitting || isOverMax || isEmpty}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50 shadow-theme-xs transition-colors"
          >
            {isSubmitting && <ToothSpinner size={16} color="#ffffff" />}
            <span>
              {isDeductOnly
                ? t("payments.confirmDeductButton", "Confirm Deduct")
                : t("payments.recordButton", "Confirm Payment")}
            </span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
