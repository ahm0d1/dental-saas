"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/modal";
import Badge from "@/components/ui/badge/Badge";
import ToothSpinner from "@/components/common/ToothSpinner";
import { ErrorState } from "@/components/common/ErrorState";
import { useAuth, useCan, useEnumLabels, useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { Invoice, InvoiceStatus, NEW_ENTRY_PAYMENT_METHODS, PaymentMethod, RefundType } from "@/types";
import { invoicesApi } from "../api/invoicesApi";
import { paymentsApi } from "@/features/payments/api/paymentsApi";
import { InvoiceTreatmentSummary, invoiceHasTreatment } from "./InvoiceTreatmentSummary";
import { InvoiceRefundDetails } from "@/features/refunds/components/InvoiceRefundDetails";
import { InvoiceRefundDueAlert } from "./InvoiceRefundDueAlert";
import { SelectMenu } from "@/components/form/SelectMenu";
import { RefundFormModal } from "@/features/refunds/components/RefundFormModal";
import { canRefundInvoice, invoicePaidAmount, invoiceRefundState, refundableByMethod } from "@/features/refunds/constants/refundReasons";
import { CalenderIcon, UserIcon, DocsIcon } from "@/icons";

interface InvoiceDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  invoiceId: string | null;
  onRecordPayment?: (invoice: Invoice) => void;
  onChanged?: () => void;
  nested?: boolean;
}

export const InvoiceDetailModal: React.FC<InvoiceDetailModalProps> = ({
  isOpen,
  onClose,
  invoiceId,
  onRecordPayment,
  onChanged,
  nested = false,
}) => {
  const { t, formatCurrency, formatDate, formatDateTime } = useLocale();
  const { getLabel, getOptions } = useEnumLabels();
  const methodOptions = getOptions("paymentMethod", NEW_ENTRY_PAYMENT_METHODS);
  const { toast } = useToast();
  const { user } = useAuth();
  const canCreatePayment = useCan("payment:create");
  const canDeduct = useCan("payment:deduct");
  const [isRefundOpen, setIsRefundOpen] = useState(false);
  const [refundMode, setRefundMode] = useState<RefundType>("partial");

  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorState, setErrorState] = useState<{ message: string; statusCode?: number } | null>(null);
  const [paymentAmount, setPaymentAmount] = useState(0);
  // While false, the amount follows "remaining - deduct" on its own.
  const [paymentAmountTouched, setPaymentAmountTouched] = useState(false);
  const [deductAmount, setDeductAmount] = useState(0);
  const [deductReason, setDeductReason] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
  const idempotencyKey = useRef(crypto.randomUUID());
  const loadInvoice = useCallback(async (id: string, options?: { silent?: boolean }) => {
    if (!options?.silent) {
      setIsLoading(true);
    }
    setErrorState(null);
    try {
      const data = await invoicesApi.getInvoice(id);
      setInvoice(data);
      setPaymentAmount(Math.floor(Number(data.remaining_amount) || Number(data.total_amount) || 0));
      setPaymentAmountTouched(false);
      setDeductAmount(0);
      setDeductReason("");
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorState({ message: err.message, statusCode: err.status });
      } else {
        setErrorState({
          message: err instanceof Error ? err.message : t("invoices.loadError", "Failed to load invoice details"),
        });
      }
    } finally {
      if (!options?.silent) {
        setIsLoading(false);
      }
    }
  }, [t]);

  useEffect(() => {
    if (isOpen && invoiceId) {
      idempotencyKey.current = crypto.randomUUID();
      void loadInvoice(invoiceId);
    } else {
      setInvoice(null);
    }
  }, [isOpen, invoiceId, loadInvoice]);

  const canRecordPayment = Boolean(
    canCreatePayment &&
    invoice &&
    invoice.status !== "refunded" &&
    invoice.status !== "cancelled" &&
    Number(invoice.remaining_amount) > 0
  );
  const showRefundButton = invoice ? canRefundInvoice(invoice, user?.role, user?.permissions) : false;
  const refundRooms = invoice ? refundableByMethod(invoice.payments, invoice.refunds) : [];
  const fullRefundAllowed = refundRooms.length === 1;
  const refundState = invoice ? invoiceRefundState(invoice) : "none";

  const openRefund = (mode: RefundType) => {
    setRefundMode(mode);
    setIsRefundOpen(true);
  };
  const submitPayment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSubmittingPayment) return;
    if (!invoice) return;
    if (onRecordPayment) {
      onRecordPayment(invoice);
      return;
    }
    const amount = Number(paymentAmount) || 0;
    const deduct = canDeduct ? Number(deductAmount) || 0 : 0;
    if (amount + deduct <= 0) {
      toast.error(t("payments.amountOrDeductRequired", "Enter a payment amount or a deduct amount."));
      return;
    }
    if (deduct > 0 && !deductReason.trim()) {
      toast.error(t("payments.deductReasonRequired", "A deduct reason is required when deducting."));
      return;
    }
    setIsSubmittingPayment(true);
    try {
      await paymentsApi.createPayment(invoice.id, {
        amount,
        deduct_amount: deduct,
        deduct_reason: deductReason.trim() || null,
        method: paymentMethod,
        notes: paymentNotes || null,
      }, idempotencyKey.current);
      idempotencyKey.current = crypto.randomUUID();
      toast.success(t("payments.createSuccess", "Payment recorded successfully"));
      await loadInvoice(invoice.id, { silent: true });
      onChanged?.();
      setPaymentNotes("");
      setDeductAmount(0);
      setDeductReason("");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("payments.paymentFailed", "Failed to record payment"));
      if (err instanceof ApiError && err.status === 409) {
        await loadInvoice(invoice.id, { silent: true });
        onChanged?.();
      } else if (err instanceof ApiError && err.errors?.idempotency_key) {
        idempotencyKey.current = crypto.randomUUID();
      }
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  if (!isOpen) return null;

  const appliedDeduct = canDeduct ? deductAmount : 0;
  const maxPaymentAmount = Math.max(0, Math.floor(Number(invoice?.remaining_amount) || 0) - appliedDeduct);

  const getStatusBadgeColor = (status: InvoiceStatus) => {
    switch (status) {
      case "paid":
        return "success";
      case "partial":
        return "warning";
      case "unpaid":
        return "error";
      case "cancelled":
        return "light";
      case "refunded":
        return "info";
      default:
        return "light";
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} nested={nested} className="max-w-2xl p-6 max-h-[90vh] overflow-y-auto">
      <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 pb-4 mb-4">
        <h3 className="text-lg font-semibold text-gray-800 dark:text-white flex items-center gap-2">
          <DocsIcon className="w-6 h-6 fill-current text-brand-500" />
          <span>
            {t("invoices.detailTitle", "Invoice Details")}{" "}
            <span dir="ltr">#{invoiceId?.slice(0, 8)}</span>
          </span>
        </h3>
      </div>

      {isLoading && (
        <div className="flex items-center justify-center py-12">
          <ToothSpinner size={32} />
        </div>
      )}

      {errorState && (
        <ErrorState
          message={errorState.message}
          statusCode={errorState.statusCode}
          onRetry={() => invoiceId && loadInvoice(invoiceId)}
        />
      )}

      {invoice && !isLoading && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-gray-50 dark:bg-gray-800/40 border border-gray-100 dark:border-gray-800">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm text-gray-900 dark:text-white font-bold">
                <UserIcon className="w-6 h-6 text-brand-500 fill-current" />
                <span>{invoice.patient?.full_name || invoice.patient_id}</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-gray-500">
                <CalenderIcon className="w-4 h-4" />
                <span>{formatDate(invoice.created_at)}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge color={getStatusBadgeColor(invoice.status)}>
                {getLabel("invoiceStatus", invoice.status)}
              </Badge>
              {invoice.status !== "refunded" && refundState === "partial" && (
                <Badge color="warning">{t("refunds.partiallyRefunded", "Partially refunded")}</Badge>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
              <span className="text-[11px] font-semibold text-gray-500 uppercase block">
                {t("invoices.totalAmount", "Total Amount")}
              </span>
              <span className="text-base font-bold font-mono text-gray-900 dark:text-white">
                {formatCurrency(invoice.total_amount)}
              </span>
            </div>
            <div className="p-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
              <span className="text-[11px] font-semibold text-gray-500 uppercase block">
                {t("invoices.totalCollected", "Total Collected")}
              </span>
              <span className="text-base font-bold font-mono text-emerald-600 dark:text-emerald-400">
                {formatCurrency(Math.max(0, invoicePaidAmount(invoice)))}
              </span>
            </div>
            <div className="p-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
              <span className="text-[11px] font-semibold text-gray-500 uppercase block">
                {t("invoices.deductedAmount", "Deducted")}
              </span>
              <span className="text-base font-bold font-mono text-amber-600 dark:text-amber-400">
                {formatCurrency(
                  Math.max(
                    0,
                    invoice.deducted_amount ??
                      (invoice.payments || []).reduce((sum, payment) => sum + Number(payment.deduct_amount || 0), 0)
                  )
                )}
              </span>
            </div>
            <div className="p-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
              <span className="text-[11px] font-semibold text-gray-500 uppercase block">
                {t("invoices.remainingAmount", "Outstanding")}
              </span>
              <span className="text-base font-bold font-mono text-rose-600 dark:text-rose-400">
                {formatCurrency(Math.max(0, Number(invoice.remaining_amount) || 0))}
              </span>
            </div>
          </div>

          <InvoiceRefundDueAlert invoice={invoice} />

          {(invoice.refunds?.length || invoice.status === "refunded") ? <InvoiceRefundDetails invoice={invoice} /> : null}

          {showRefundButton && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => openRefund("partial")}
                className="px-4 py-2 text-sm font-semibold text-white bg-violet-600 rounded-lg hover:bg-violet-700"
              >
                {t("invoices.partialRefundButton", "Partial refund")}
              </button>
              {fullRefundAllowed ? (
                <button
                  type="button"
                  onClick={() => openRefund("full")}
                  className="px-4 py-2 text-sm font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700"
                >
                  {t("invoices.fullRefundButton", "Full refund")}
                </button>
              ) : refundRooms.length > 1 ? (
                <span className="max-w-xs text-xs text-gray-500 dark:text-gray-400">
                  {t(
                    "refunds.fullNeedsSeparateMethods",
                    "This invoice was paid more than one way. Refund each method separately.",
                  )}
                </span>
              ) : null}
            </div>
          )}

          {invoiceHasTreatment(invoice) && <InvoiceTreatmentSummary invoice={invoice} />}

          {canRecordPayment && (
            <form onSubmit={submitPayment} className="rounded-xl border border-emerald-100 dark:border-emerald-900/40 p-4 space-y-3">
              <h4 className="text-sm font-bold text-gray-900 dark:text-white">
                {t("payments.createTitle", "Record Payment")}
              </h4>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-500 mb-1">
                    {t("payments.amount", "Payment Amount")}
                  </label>
                  <input
                    type="number"
                    step={1}
                    min={0}
                    inputMode="numeric"
                    max={maxPaymentAmount}
                    value={paymentAmount}
                    onChange={(e) => {
                      setPaymentAmountTouched(true);
                      setPaymentAmount(
                        Math.min(Math.max(0, Math.trunc(Number(e.target.value) || 0)), maxPaymentAmount)
                      );
                    }}
                    className="h-10 w-full px-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900"
                  />
                  {appliedDeduct > 0 && (
                    <p className="mt-1 text-[11px] text-gray-500">
                      {t("payments.amountAfterDeductHint", "Due after deduct")}: {formatCurrency(maxPaymentAmount)}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-500 mb-1">
                    {t("payments.method", "Payment Method")}
                  </label>
                  <SelectMenu
                    aria-label={t("payments.method", "Payment Method")}
                    value={paymentMethod}
                    onChange={(next) => setPaymentMethod(next as PaymentMethod)}
                    options={methodOptions.map((opt) => ({ value: opt.value, label: opt.label }))}
                  />
                </div>
                {canDeduct && (
                  <>
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-500 mb-1">
                        {t("payments.deductAmount", "Deduct")}
                      </label>
                      <input
                        type="number"
                        step={1}
                        min={0}
                        inputMode="numeric"
                        max={Math.floor(Number(invoice.remaining_amount))}
                        value={deductAmount}
                        onChange={(e) => {
                          const remainingWhole = Math.floor(Number(invoice.remaining_amount) || 0);
                          const nextDeduct = Math.min(
                            Math.max(0, Math.trunc(Number(e.target.value) || 0)),
                            remainingWhole
                          );
                          setDeductAmount(nextDeduct);
                          if (!paymentAmountTouched) {
                            setPaymentAmount(remainingWhole - nextDeduct);
                          } else {
                            setPaymentAmount((prev) => Math.min(prev, remainingWhole - nextDeduct));
                          }
                        }}
                        className="h-10 w-full px-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-gray-500 mb-1">
                        {t("payments.deductReason", "Deduct Reason")}
                      </label>
                      <input
                        value={deductReason}
                        onChange={(e) => setDeductReason(e.target.value)}
                        placeholder={t("payments.deductReasonPlaceholder", "Why this amount is being deducted...")}
                        className="h-10 w-full px-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-sm"
                      />
                    </div>
                  </>
                )}
              </div>
              <input
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
                placeholder={t("payments.notesPlaceholder", "Transaction ID, check number, or payment reference...")}
                className="w-full h-10 px-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-sm"
              />
              <button
                type="submit"
                disabled={isSubmittingPayment}
                className="px-4 py-2 text-sm font-medium text-white bg-emerald-600 rounded-lg disabled:opacity-50"
              >
                {isSubmittingPayment
                  ? t("common.saving", "Saving...")
                  : t("payments.recordButton", "Confirm Payment")}
              </button>
            </form>
          )}

          {invoice.payments && invoice.payments.length > 0 && (
            <div>
              <h4 className="text-sm font-bold text-gray-900 dark:text-white mb-2">
                {t("invoices.paymentHistory", "Recorded Payments")}
              </h4>
              <div className="space-y-2">
                {invoice.payments.map((pmt) => (
                  <div
                    key={pmt.id}
                    className="flex items-center justify-between p-3 rounded-lg border border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-gray-900 dark:text-white me-2">
                        {formatCurrency(pmt.amount)}
                      </span>
                      <Badge color="info">{getLabel("paymentMethod", pmt.method) || pmt.method}</Badge>
                      {Number(pmt.deduct_amount) > 0 && (
                        <span className="text-amber-700 dark:text-amber-400 ms-2">
                          {t("payments.deductInline", "Deduct")} {formatCurrency(pmt.deduct_amount)}
                          {pmt.deduct_reason ? ` · ${pmt.deduct_reason}` : ""}
                        </span>
                      )}
                      {pmt.notes && <span className="text-gray-500 ms-2">({pmt.notes})</span>}
                    </div>
                    <span className="text-gray-400">{formatDateTime(pmt.paid_at || pmt.created_at)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <RefundFormModal
        isOpen={isRefundOpen}
        onClose={() => setIsRefundOpen(false)}
        invoice={invoice}
        mode={refundMode}
        onSuccess={() => {
          if (invoiceId) void loadInvoice(invoiceId, { silent: true });
          onChanged?.();
        }}
      />

      <div className="flex justify-end pt-4 border-t border-gray-100 dark:border-gray-800 mt-6">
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
