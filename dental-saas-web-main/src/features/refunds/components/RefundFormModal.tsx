"use client";

import React, { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useEnumLabels, useLocale, useToast } from "@/hooks";
import { useCashOutCheck } from "@/features/treasury/hooks/useCashOutCheck";
import { ApiError } from "@/lib/api";
import { Invoice, PaymentMethod, RefundReasonCode, RefundType } from "@/types";
import { refundsApi } from "../api/refundsApi";
import { invoiceOutstanding, invoicePaidAmount, refundableByMethod, REFUND_REASON_CODES, REFUND_REASON_NOTE_MAX } from "../constants/refundReasons";

interface RefundFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  invoice: Invoice | null;
  onSuccess: () => void;
  mode?: RefundType;
}

function nonNegative(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function money(value: number): number {
  return Math.round(nonNegative(value) * 100) / 100;
}

export const RefundFormModal: React.FC<RefundFormModalProps> = ({
  isOpen,
  onClose,
  invoice,
  onSuccess,
  mode = "partial",
}) => {
  const { t, formatCurrency } = useLocale();
  const { toast } = useToast();
  const { getOptions, getLabel } = useEnumLabels();
  const confirmCashOut = useCashOutCheck(isOpen);

  const reasonOptions = getOptions("refundReason", REFUND_REASON_CODES);
  const isFull = mode === "full";
  const rooms = invoice ? refundableByMethod(invoice.payments, invoice.refunds) : [];
  const fullAllowed = rooms.length === 1;
  const defaultRoom = rooms.reduce<(typeof rooms)[number] | undefined>(
    (best, room) => (!best || room.piasters > best.piasters ? room : best),
    undefined,
  );

  const [amount, setAmount] = useState(0);
  const [reasonCode, setReasonCode] = useState<RefundReasonCode | "">("");
  const [reasonNote, setReasonNote] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [refundedPaymentId, setRefundedPaymentId] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const idempotencyKey = useRef(crypto.randomUUID());

  const netPaid = invoice ? invoicePaidAmount(invoice) : 0;
  const outstanding = invoice ? invoiceOutstanding(invoice) : 0;
  const cap = money(netPaid);
  const selectedRoom = rooms.find((room) => room.method === method) ?? defaultRoom;
  const methodCap = selectedRoom ? selectedRoom.piasters / 100 : 0;
  const blockedFull = isFull && !fullAllowed;
  const refundAmount = blockedFull ? 0 : isFull ? methodCap : money(amount);
  const isOther = reasonCode === "other";
  const noteLength = reasonNote.length;
  const canConfirm =
    Boolean(reasonCode) &&
    (!isOther || reasonNote.trim().length > 0) &&
    refundAmount > 0 &&
    refundAmount <= methodCap + 0.001 &&
    !blockedFull &&
    !isSubmitting;

  const collectedAfter = money(Math.max(0, netPaid - refundAmount));
  const outstandingAfter = money(outstanding + refundAmount);

  useEffect(() => {
    if (!isOpen || !invoice) return;
    const nextRooms = refundableByMethod(invoice.payments, invoice.refunds);
    const nextDefault = nextRooms.reduce<(typeof nextRooms)[number] | undefined>(
      (best, room) => (!best || room.piasters > best.piasters ? room : best),
      undefined,
    );
    setAmount(0);
    setReasonCode("");
    setReasonNote("");
    setMethod(nextDefault?.method ?? "cash");
    setRefundedPaymentId("");
  }, [isOpen, invoice, isFull]);

  useEffect(() => {
    if (!isOpen) return;
    idempotencyKey.current = crypto.randomUUID();
    setGeneralError(null);
    setFieldErrors({});
  }, [isOpen]);

  useEffect(() => {
    if (isOther) {
      noteRef.current?.focus();
    }
  }, [isOther]);

  const handleReasonChange = (value: RefundReasonCode | "") => {
    setReasonCode(value);
    if (value !== "other") {
      setReasonNote("");
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!invoice || !canConfirm || !reasonCode) return;
    if (method === "cash" && !confirmCashOut(refundAmount.toFixed(2))) return;

    setIsSubmitting(true);
    setGeneralError(null);
    setFieldErrors({});
    try {
      await refundsApi.createRefund(invoice.id, {
        type: isFull ? "full" : "partial",
        ...(isFull ? {} : { amount: money(amount) }),
        reason_code: reasonCode,
        reason_note: reasonCode === "other" ? reasonNote.trim() : null,
        refunded_payment_id: !isFull && refundedPaymentId ? refundedPaymentId : null,
        method,
      }, idempotencyKey.current);
      toast.success(t("refunds.createSuccess", "Refund recorded successfully."));
      onSuccess();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setGeneralError(err.message);
        if (err.errors) setFieldErrors(err.errors);
        if (err.status === 409) {
          onSuccess();
        } else if (err.errors?.idempotency_key) {
          idempotencyKey.current = crypto.randomUUID();
        }
      } else {
        setGeneralError(t("refunds.createError", "Failed to record the refund."));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen || !invoice) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      busy={isSubmitting}
      title={isFull ? t("refunds.fullTitle", "Full refund") : t("refunds.partialTitle", "Partial refund")}
      description={
        isFull
          ? t(
              "refunds.fullSubtitle",
              "This returns the whole amount the patient has paid on this invoice. The treatment itself is not changed."
            )
          : t(
              "refunds.partialSubtitle",
              "Refund any paid amount. The invoice stays open so you can record another payment or refund."
            )
      }
      className="max-w-lg p-6"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {generalError && <FormErrorAlert message={generalError} />}

        <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/40 p-3 text-sm space-y-1">
          <div className="flex justify-between gap-3">
            <span className="text-gray-500">{t("invoices.invoiceId", "Invoice ID")}</span>
            <span className="font-mono font-medium text-gray-900 dark:text-white">#{invoice.id.slice(0, 8)}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-gray-500">{t("invoices.patient", "Patient")}</span>
            <span className="font-medium text-gray-900 dark:text-white">
              {invoice.patient?.full_name || invoice.patient_id}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-gray-500">{t("refunds.totalCollected", "Total collected")}</span>
            <span className="font-mono font-bold text-gray-900 dark:text-white">{formatCurrency(netPaid)}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-gray-500">{t("invoices.remainingAmount", "Remaining Balance")}</span>
            <span className="font-mono font-medium text-gray-900 dark:text-white">{formatCurrency(outstanding)}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-gray-500">{t("refunds.cap", "Maximum refund")}</span>
            <span className="font-mono font-bold text-gray-900 dark:text-white">{formatCurrency(cap)}</span>
          </div>
        </div>

        {blockedFull ? (
          <p className="rounded-lg border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-950/20 p-3 text-sm text-amber-800 dark:text-amber-300">
            {t(
              "refunds.fullNeedsSeparateMethods",
              "This invoice was paid more than one way. Refund each method separately.",
            )}
          </p>
        ) : isFull ? (
          <div className="rounded-lg border border-violet-100 dark:border-violet-900/40 bg-violet-50/60 dark:bg-violet-950/20 p-3 text-sm">
            <span className="text-xs font-semibold text-gray-500 uppercase block mb-1">
              {t("refunds.amount", "Refund amount")}
            </span>
            <span className="font-mono text-lg font-bold text-violet-700 dark:text-violet-300">
              {formatCurrency(methodCap)}
            </span>
          </div>
        ) : (
          <FormField
            label={t("refunds.amount", "Refund amount")}
            required
            error={fieldErrors.amount}
            hint={t("refunds.methodMaxHint", "Up to {max} by this method.").replace("{max}", selectedRoom?.left ?? "0.00")}
          >
            <input
              aria-label={t("refunds.amount", "Refund amount")}
              type="number"
              min={0}
              step="0.01"
              max={methodCap}
              value={amount}
              onChange={(e) => setAmount(money(Number(e.target.value)))}
              className="h-10 w-full rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-3 text-sm text-gray-900 dark:text-white"
            />
          </FormField>
        )}

        {!isFull && (invoice.payments || []).length > 0 && (
          <FormField label={t("refunds.originalPayment", "Original payment (optional)")} error={fieldErrors.refunded_payment_id}>
            <select
              aria-label={t("refunds.originalPayment", "Original payment (optional)")}
              value={refundedPaymentId}
              onChange={(e) => setRefundedPaymentId(e.target.value)}
              className="h-10 w-full rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-3 text-sm text-gray-900 dark:text-white"
            >
              <option value="">{t("refunds.originalPaymentPlaceholder", "Not linked")}</option>
              {(invoice.payments || []).map((payment) => (
                <option key={payment.id} value={payment.id}>
                  {formatCurrency(nonNegative(Number(payment.amount) || 0))} · {getLabel("paymentMethod", payment.method) || payment.method}
                </option>
              ))}
            </select>
          </FormField>
        )}

        <FormField
          label={t("refunds.reason", "Reason")}
          required
          error={fieldErrors.reason || fieldErrors.reason_code}
        >
          <select
            aria-label={t("refunds.reason", "Reason")}
            value={reasonCode}
            onChange={(e) => handleReasonChange(e.target.value as RefundReasonCode | "")}
            className="h-10 w-full rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-3 text-sm text-gray-900 dark:text-white"
          >
            <option value="">{t("refunds.reasonPlaceholder", "Select a reason")}</option>
            {reasonOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </FormField>

        {isOther && (
          <FormField
            label={t("refunds.otherNote", "Please specify")}
            required
            error={fieldErrors.notes || fieldErrors.reason_note}
            hint={`${noteLength}/${REFUND_REASON_NOTE_MAX}`}
          >
            <textarea
              ref={noteRef}
              aria-label={t("refunds.otherNote", "Please specify")}
              value={reasonNote}
              maxLength={REFUND_REASON_NOTE_MAX}
              rows={3}
              onChange={(e) => setReasonNote(e.target.value.slice(0, REFUND_REASON_NOTE_MAX))}
              className="w-full rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-2.5 text-sm text-gray-900 dark:text-white"
            />
          </FormField>
        )}

        <FormField label={t("refunds.method", "Refund method")} required error={fieldErrors.method}>
          <select
            aria-label={t("refunds.method", "Refund method")}
            value={method}
            onChange={(e) => {
              const next = e.target.value as PaymentMethod;
              const room = rooms.find((item) => item.method === next);
              setMethod(next);
              if (room) {
                setAmount((current) => Math.min(money(current), room.piasters / 100));
              }
            }}
            className="h-10 w-full rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-3 text-sm text-gray-900 dark:text-white"
          >
            {rooms.map((room) => (
              <option key={room.method} value={room.method}>
                {t("refunds.methodUpTo", "{method} — up to {max}")
                  .replace("{method}", getLabel("paymentMethod", room.method))
                  .replace("{max}", room.left)}
              </option>
            ))}
          </select>
        </FormField>

        {refundAmount > 0 && (
          <div className="rounded-lg border border-gray-200 dark:border-gray-800 p-3 text-sm space-y-1">
            <div className="flex justify-between gap-3">
              <span className="text-gray-500">{t("refunds.collectedAfter", "Collected after refund")}</span>
              <span className="font-mono font-medium text-emerald-700 dark:text-emerald-400">
                {formatCurrency(collectedAfter)}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-gray-500">{t("refunds.outstandingAfter", "Outstanding after refund")}</span>
              <span className="font-mono font-medium text-rose-700 dark:text-rose-400">
                {formatCurrency(outstandingAfter)}
              </span>
            </div>
          </div>
        )}

        <div className="rounded-lg border border-amber-200 dark:border-amber-900/40 bg-amber-50 dark:bg-amber-950/20 p-3 text-xs text-amber-800 dark:text-amber-300">
          {isFull
            ? t(
                "refunds.fullWarning",
                "This returns every remaining payment on this invoice. It cannot be undone. Payments stay on the invoice for history."
              )
            : t(
                "refunds.partialWarning",
                "This action is final and cannot be undone. The invoice stays open for another payment or refund. Payments stay on the invoice for history."
              )}
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <button
            type="submit"
            disabled={!canConfirm}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-50"
          >
            {isSubmitting && <ToothSpinner size={16} />}
            <span>
              {isFull
                ? t("refunds.confirmFullButton", "Confirm full refund")
                : t("refunds.confirmPartialButton", "Confirm partial refund")}
            </span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
