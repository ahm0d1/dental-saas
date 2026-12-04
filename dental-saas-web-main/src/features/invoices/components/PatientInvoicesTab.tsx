"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { InvoiceListItem, InvoiceStatus, NEW_ENTRY_PAYMENT_METHODS, PatientInvoicesSummary, PaymentMethod } from "@/types";
import { InvoiceStatusBadge } from "@/components/common/InvoiceStatusBadge";
import { TableIconButton } from "@/components/common/TableIconButton";
import { invoicesApi } from "../api/invoicesApi";
import { useCan, useEnumLabels, useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import ToothSpinner from "@/components/common/ToothSpinner";
import { InvoiceDetailModal } from "./InvoiceDetailModal";
import { EyeIcon, PageIcon } from "@/icons";
import { SelectMenu } from "@/components/form/SelectMenu";
import { paymentsApi } from "@/features/payments/api/paymentsApi";
import { Modal } from "@/components/ui/modal";

interface PatientInvoicesTabProps {
  patientId: string;
}

export const PatientInvoicesTab: React.FC<PatientInvoicesTabProps> = ({ patientId }) => {
  const { t, formatCurrency, formatDate } = useLocale();
  const { getLabel, getOptions } = useEnumLabels();
  const { toast } = useToast();
  const canDeduct = useCan("payment:deduct");

  const [invoices, setInvoices] = useState<InvoiceListItem[]>([]);
  const [summary, setSummary] = useState<PatientInvoicesSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const [paymentInvoice, setPaymentInvoice] = useState<InvoiceListItem | null>(null);

  // Payment form state
  const [paymentAmount, setPaymentAmount] = useState<number>(0);
  const [deductAmount, setDeductAmount] = useState<number>(0);
  const [deductReason, setDeductReason] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
  const idempotencyKey = useRef(crypto.randomUUID());

  const fetchInvoiceData = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) {
      setIsLoading(true);
    }
    try {
      const [listRes, summaryRes] = await Promise.all([
        invoicesApi.getInvoices({ patient_id: patientId, per_page: 50 }),
        invoicesApi.getPatientSummary(patientId),
      ]);
      setInvoices(listRes.items);
      setSummary(summaryRes);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("patientProfile.invoicesLoadFailed", "Failed to load invoices"));
    } finally {
      if (!options?.silent) {
        setIsLoading(false);
      }
    }
  }, [patientId, t, toast]);

  useEffect(() => {
    fetchInvoiceData();
  }, [fetchInvoiceData]);

  useEffect(() => {
    if (!paymentInvoice) return;
    idempotencyKey.current = crypto.randomUUID();
  }, [paymentInvoice]);

  const handleOpenPaymentModal = (invoice: InvoiceListItem) => {
    setPaymentInvoice(invoice);
    setPaymentAmount(Math.floor(invoice.remaining_amount || invoice.total_amount || 0));
    setDeductAmount(0);
    setDeductReason("");
    setPaymentMethod("cash");
    setPaymentNotes("");
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingPayment) return;
    if (!paymentInvoice) return;

    setIsSubmittingPayment(true);
    try {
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
      await paymentsApi.createPayment(paymentInvoice.id, {
        amount,
        deduct_amount: deduct,
        deduct_reason: deductReason.trim() || null,
        method: paymentMethod,
        notes: paymentNotes || null,
      }, idempotencyKey.current);
      toast.success(t("payments.createSuccess", "Payment recorded successfully"));
      setPaymentInvoice(null);
      void fetchInvoiceData({ silent: true });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("payments.paymentFailed", "Failed to record payment"));
      if (err instanceof ApiError && err.status === 409) {
        void fetchInvoiceData({ silent: true });
      } else if (err instanceof ApiError && err.errors?.idempotency_key) {
        idempotencyKey.current = crypto.randomUUID();
      }
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  if (isLoading) {
    return (
      <div className="py-12 text-center text-sm text-gray-500 dark:text-gray-400 flex items-center justify-center gap-2">
        <ToothSpinner size={24} />
        <span>{t("patientProfile.loadingInvoices", "Loading patient invoices...")}</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 shadow-xs">
          <span className="text-xs font-medium text-gray-500 uppercase tracking-wide">{t("patientProfile.totalBilled", "Total Billed")}</span>
          <p className="mt-2 text-2xl font-bold text-gray-900 dark:text-white">
            {formatCurrency(summary?.total_invoiced || summary?.total_billed || 0)}
          </p>
          <span className="text-xs text-gray-400 mt-1 block">
            {summary?.total_invoices || summary?.total_invoices_count || invoices.length} {t("patientProfile.totalInvoices", "Total Invoices")}
          </span>
        </div>

        <div className="rounded-xl border border-emerald-100 dark:border-emerald-950/50 bg-emerald-50/50 dark:bg-emerald-950/20 p-5 shadow-xs">
          <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 uppercase tracking-wide">{t("patientProfile.totalCollected", "Total Collected")}</span>
          <p className="mt-2 text-2xl font-bold text-emerald-700 dark:text-emerald-300">
            {formatCurrency(
              summary?.total_collected ??
                Math.max(0, (summary?.total_paid || 0) - (summary?.total_refunded || 0))
            )}
          </p>
          <span className="text-xs text-emerald-600/80 dark:text-emerald-400/80 mt-1 block">
            {t("patientProfile.paymentsReceived", "Payments Received")}
          </span>
        </div>

        <div className="rounded-xl border border-amber-100 dark:border-amber-950/50 bg-amber-50/50 dark:bg-amber-950/20 p-5 shadow-xs">
          <span className="text-xs font-medium text-amber-700 dark:text-amber-400 uppercase tracking-wide">{t("patientProfile.outstandingBalance", "Outstanding Balance")}</span>
          <p className="mt-2 text-2xl font-bold text-amber-700 dark:text-amber-300">
            {formatCurrency(summary?.total_remaining || 0)}
          </p>
          <span className="text-xs text-amber-600/80 dark:text-amber-400/80 mt-1 block">
            {t("patientProfile.pendingPayment", "Pending Payment")}
          </span>
        </div>
      </div>

      <h3 className="text-base font-bold text-gray-900 dark:text-white">
        {t("patientProfile.invoicesTitle", "Invoices & Payment Records")}
      </h3>

      {/* Invoice List */}
      {invoices.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-12 text-center">
          <div className="mx-auto w-12 h-12 rounded-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center text-gray-400 mb-3">
            <PageIcon className="w-6 h-6 fill-current" />
          </div>
          <h4 className="text-base font-semibold text-gray-900 dark:text-white">{t("patientProfile.noInvoicesTitle", "No Invoices Found")}</h4>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400 max-w-md mx-auto">
            {t(
              "patientProfile.noInvoicesDescription",
              "This patient does not have any invoices yet. Invoices are created automatically from the treatment plan."
            )}
          </p>
        </div>
      ) : (
        <div className="dental-table-shell">
          <div className="overflow-x-auto custom-scrollbar">
            <table className="dental-table">
              <thead className="dental-table-head">
                <tr>
                  <th className="dental-table-th">{t("patientProfile.invoiceNumber", "Invoice #")}</th>
                  <th className="dental-table-th">{t("patientProfile.date", "Date")}</th>
                  <th className="dental-table-th">{t("patientProfile.totalBilled", "Total Billed")}</th>
                  <th className="dental-table-th">{t("patientProfile.remaining", "Remaining")}</th>
                  <th className="dental-table-th">{t("patientProfile.status", "Status")}</th>
                  <th className="dental-table-th">{t("patientProfile.actions", "Actions")}</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv, rowIdx) => (
                  <tr
                    key={inv.id}
                    className={`dental-table-row ${rowIdx % 2 === 1 ? "dental-table-row-alt" : ""}`}
                  >
                    <td className="dental-table-td font-mono text-sm text-brand-500 dark:text-blue-light-300">
                      <span dir="ltr">#{inv.id.slice(0, 8)}</span>
                    </td>
                    <td className="dental-table-td text-xs text-gray-500">
                      {inv.created_at ? formatDate(inv.created_at) : "-"}
                    </td>
                    <td className="dental-table-td font-mono text-sm">
                      {formatCurrency(inv.total_amount)}
                    </td>
                    <td className="dental-table-td text-xs text-gray-500">
                      {inv.status === "refunded"
                        ? formatCurrency(0)
                        : inv.remaining_amount > 0
                          ? formatCurrency(inv.remaining_amount)
                          : t("patientProfile.paidInFull", "Paid in full")}
                    </td>
                    <td className="dental-table-td">
                      <InvoiceStatusBadge status={inv.status as InvoiceStatus}>
                        {getLabel("invoiceStatus", inv.status)}
                      </InvoiceStatusBadge>
                    </td>
                    <td className="dental-table-td">
                      <div className="flex items-center justify-end gap-1">
                        <TableIconButton
                          onClick={() => setSelectedInvoiceId(inv.id)}
                          title={t("patientProfile.viewInvoice", "View invoice")}
                          aria-label={t("patientProfile.viewInvoice", "View invoice")}
                        >
                          <EyeIcon className="w-[18px] h-[18px] fill-current" />
                        </TableIconButton>
                        {inv.status !== "refunded" && inv.remaining_amount > 0 && (
                          <button
                            type="button"
                            onClick={() => handleOpenPaymentModal(inv)}
                            className="inline-flex h-8 items-center rounded-lg bg-brand-500 px-3 text-xs font-medium text-white hover:bg-brand-600 transition-colors"
                          >
                            {t("patientProfile.setPayment", "Set Payment")}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* View Invoice Detail Modal */}
      {selectedInvoiceId && (
        <InvoiceDetailModal
          isOpen={!!selectedInvoiceId}
          onClose={() => setSelectedInvoiceId(null)}
          invoiceId={selectedInvoiceId}
          onChanged={() => void fetchInvoiceData({ silent: true })}
        />
      )}

      {/* Record Payment Modal */}
      {paymentInvoice && (
        <Modal isOpen={!!paymentInvoice} onClose={() => setPaymentInvoice(null)} className="max-w-md p-6">
          <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-4">
            {t("patientProfile.recordPayment", "Record Payment for Invoice")}{" "}
            <span dir="ltr">#{paymentInvoice.id.slice(0, 8)}</span>
          </h3>
          <form onSubmit={handleRecordPayment} className="space-y-4 text-sm">
            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">
                {t("patientProfile.paymentAmount", "Payment Amount")}
              </label>
              <input
                type="number"
                step={1}
                min={0}
                inputMode="numeric"
                max={Math.floor(paymentInvoice.remaining_amount || paymentInvoice.total_amount)}
                value={paymentAmount}
                onChange={(e) =>
                  setPaymentAmount(
                    Math.min(
                      Math.max(0, Math.trunc(Number(e.target.value) || 0)),
                      Math.floor(paymentInvoice.remaining_amount || paymentInvoice.total_amount)
                    )
                  )
                }
                className="w-full h-10 px-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-white"
              />
              <span className="text-xs text-gray-400 mt-1 block">
                {t("patientProfile.remainingBalance", "Remaining balance")}: {formatCurrency(paymentInvoice.remaining_amount)}
              </span>
            </div>

            {canDeduct && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-gray-500 mb-1">
                    {t("patientProfile.deduct", "Deduct")}
                  </label>
                  <input
                    type="number"
                    step={1}
                    min={0}
                    inputMode="numeric"
                    max={Math.floor(paymentInvoice.remaining_amount || paymentInvoice.total_amount)}
                    value={deductAmount}
                    onChange={(e) =>
                      setDeductAmount(
                        Math.min(
                          Math.max(0, Math.trunc(Number(e.target.value) || 0)),
                          Math.floor(paymentInvoice.remaining_amount || paymentInvoice.total_amount)
                        )
                      )
                    }
                    className="w-full h-10 px-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-500 mb-1">
                    {t("patientProfile.deductReason", "Deduct Reason")}
                  </label>
                  <input
                    value={deductReason}
                    onChange={(e) => setDeductReason(e.target.value)}
                    placeholder={t("patientProfile.deductReasonPlaceholder", "Required when deducting")}
                    className="w-full h-10 px-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-white"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">
                {t("patientProfile.paymentMethod", "Payment Method")}
              </label>
              <SelectMenu
                aria-label={t("patientProfile.paymentMethod", "Payment Method")}
                value={paymentMethod}
                onChange={(next) => setPaymentMethod(next as typeof paymentMethod)}
                options={getOptions("paymentMethod", NEW_ENTRY_PAYMENT_METHODS).map((option) => ({
                  value: option.value,
                  label: option.label,
                }))}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-500 mb-1">
                {t("patientProfile.paymentNotes", "Payment Notes")}
              </label>
              <textarea
                rows={2}
                value={paymentNotes}
                onChange={(e) => setPaymentNotes(e.target.value)}
                placeholder={t("patientProfile.paymentNotesPlaceholder", "Optional payment reference or note...")}
                className="w-full p-2.5 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-white"
              />
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-gray-100 dark:border-gray-800">
              <button
                type="button"
                onClick={() => setPaymentInvoice(null)}
                className="px-4 py-2 text-sm rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300"
              >
                {t("common.cancel", "Cancel")}
              </button>
              <button
                type="submit"
                disabled={isSubmittingPayment}
                className="px-5 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-50"
              >
                {isSubmittingPayment ? t("patientProfile.processing", "Processing...") : t("patientProfile.savePayment", "Save Payment")}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
