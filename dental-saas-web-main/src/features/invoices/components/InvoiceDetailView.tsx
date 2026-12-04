"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Badge from "@/components/ui/badge/Badge";
import ToothSpinner from "@/components/common/ToothSpinner";
import { ErrorState } from "@/components/common/ErrorState";
import { RoleGate } from "@/components/auth/RoleGate";
import { useAuth, useEnumLabels, useLocale, usePermissions } from "@/hooks";
import { ApiError } from "@/lib/api";
import { Invoice, InvoiceStatus, InvoiceListItem, RefundType } from "@/types";
import { invoicesApi } from "../api/invoicesApi";
import { InvoiceDeleteModal } from "./InvoiceDeleteModal";
import { InvoiceTreatmentSummary, invoiceHasTreatment } from "./InvoiceTreatmentSummary";
import { PaymentFormModal } from "@/features/payments/components/PaymentFormModal";
import { RefundFormModal } from "@/features/refunds/components/RefundFormModal";
import { InvoiceRefundDetails } from "@/features/refunds/components/InvoiceRefundDetails";
import { InvoiceRefundDueAlert } from "./InvoiceRefundDueAlert";
import { canRefundInvoice, invoicePaidAmount, invoiceRefundedAmount, invoiceRefundState, refundableByMethod } from "@/features/refunds/constants/refundReasons";
import {
  CalenderIcon,
  DocsIcon,
  TrashBinIcon,
  UserIcon,
} from "@/icons";

interface InvoiceDetailViewProps {
  invoiceId: string;
}

export const InvoiceDetailView: React.FC<InvoiceDetailViewProps> = ({ invoiceId }) => {
  const { t, formatCurrency, formatDateTime, locale } = useLocale();
  const { getLabel } = useEnumLabels();
  const { canDeleteInvoice } = usePermissions();
  const { user } = useAuth();
  const router = useRouter();

  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorState, setErrorState] = useState<{ message: string; statusCode?: number } | null>(null);

  // Modals for actions
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [isRefundOpen, setIsRefundOpen] = useState(false);
  const [refundMode, setRefundMode] = useState<RefundType>("partial");

  const fetchInvoice = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) {
      setIsLoading(true);
    }
    setErrorState(null);
    try {
      const data = await invoicesApi.getInvoice(invoiceId);
      setInvoice(data);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorState({ message: err.message, statusCode: err.status });
      } else {
        const msg = err instanceof Error ? err.message : t("invoices.loadError", "Failed to load invoice details");
        setErrorState({ message: msg });
      }
    } finally {
      if (!options?.silent) {
        setIsLoading(false);
      }
    }
  }, [invoiceId, t]);

  useEffect(() => {
    fetchInvoice();
  }, [fetchInvoice]);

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

  const hasRemaining = invoice ? invoice.status !== "refunded" && Number(invoice.remaining_amount) > 0 : false;
  const hasPayments = invoice?.payments && invoice.payments.length > 0;
  const showRefundButton = invoice ? canRefundInvoice(invoice, user?.role, user?.permissions) : false;
  const refundRooms = invoice ? refundableByMethod(invoice.payments, invoice.refunds) : [];
  const fullRefundAllowed = refundRooms.length === 1;
  const refundState = invoice ? invoiceRefundState(invoice) : "none";
  const refundedTotal = invoice ? invoiceRefundedAmount(invoice) : 0;

  const openRefund = (mode: RefundType) => {
    setRefundMode(mode);
    setIsRefundOpen(true);
  };

  // Adapt for InvoiceDeleteModal
  const invoiceListItem: InvoiceListItem | null = invoice
    ? {
        id: invoice.id,
        patient_id: invoice.patient_id,
        patient_name: invoice.patient?.full_name,
        total_amount: invoice.total_amount,
        remaining_amount: invoice.remaining_amount,
        status: invoice.status,
        created_at: invoice.created_at,
      }
    : null;

  return (
    <div className="space-y-6">
      {/* Breadcrumbs & Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 mb-1">
            <Link
              href="/invoices"
              className="hover:text-brand-500 transition-colors"
            >
              {t("nav.invoices", "Invoices")}
            </Link>
            <span>/</span>
            <span dir="ltr" className="font-mono text-gray-700 dark:text-gray-200">
              #{invoiceId.slice(0, 8)}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <DocsIcon className="w-6 h-6 fill-current text-brand-500" />
              <span>{t("invoices.detailTitle", "Invoice Details")}</span>
              <span dir="ltr" className="font-mono text-lg text-gray-500 dark:text-gray-400">
                #{invoiceId.slice(0, 8)}
              </span>
            </h1>

            {invoice && (
              <>
                <Badge color={getStatusBadgeColor(invoice.status)}>
                  {getLabel("invoiceStatus", invoice.status)}
                </Badge>
                {invoice.status !== "refunded" && refundState === "partial" && (
                  <Badge color="warning">{t("refunds.partiallyRefunded", "Partially refunded")}</Badge>
                )}
              </>
            )}
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
            {t("invoices.detailSubtitle", "View treatment, amount, and recorded payments.")}
          </p>
        </div>

        {/* Top Actions */}
        <div className="flex items-center gap-2 flex-wrap print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-700 transition-colors shadow-xs"
          >
            <span>🖨️</span>
            <span>{t("common.print", "Print Receipt")}</span>
          </button>

          {hasRemaining && (
            <RoleGate permission="payment:create">
              <button
                type="button"
                onClick={() => setIsPaymentOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors shadow-xs"
              >
                <DocsIcon className="w-6 h-6 fill-current" />
                <span>{t("payments.recordPayment", "Record Payment")}</span>
              </button>
            </RoleGate>
          )}

          {showRefundButton && (
            <>
              <button
                type="button"
                onClick={() => openRefund("partial")}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-violet-600 rounded-lg hover:bg-violet-700 transition-colors shadow-xs"
              >
                <span>{t("invoices.partialRefundButton", "Partial refund")}</span>
              </button>
              {fullRefundAllowed ? (
                <button
                  type="button"
                  onClick={() => openRefund("full")}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700 transition-colors shadow-xs"
                >
                  <span>{t("invoices.fullRefundButton", "Full refund")}</span>
                </button>
              ) : refundRooms.length > 1 ? (
                <span className="max-w-xs text-xs text-gray-500 dark:text-gray-400">
                  {t(
                    "refunds.fullNeedsSeparateMethods",
                    "This invoice was paid more than one way. Refund each method separately.",
                  )}
                </span>
              ) : null}
            </>
          )}

          {canDeleteInvoice && !hasPayments && (
            <button
              type="button"
              onClick={() => setIsDeleteOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-rose-600 bg-rose-50 border border-rose-100 rounded-lg hover:bg-rose-100 dark:bg-rose-950/40 dark:border-rose-900/40 dark:text-rose-400 dark:hover:bg-rose-900/60 transition-colors"
            >
              <TrashBinIcon className="w-5 h-5 fill-current" />
              <span>{t("common.delete", "Delete")}</span>
            </button>
          )}

          <Link
            href="/invoices"
            className="px-3.5 py-2 text-sm font-medium text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white transition-colors"
          >
            <span className="inline-block rtl:rotate-180">←</span> {t("invoices.backToList", "Back to Invoices")}
          </Link>
        </div>
      </div>

      {isLoading && (
        <div className="p-8 rounded-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs flex items-center justify-center min-h-[350px]">
          <ToothSpinner size={32} />
        </div>
      )}

      {errorState && (
        <ErrorState
          message={errorState.message}
          statusCode={errorState.statusCode}
          onRetry={fetchInvoice}
        />
      )}

      {invoice && !isLoading && (
        <div className="space-y-6">
          {/* Top Patient & Metadata Banner */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-5 rounded-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
            {/* Patient Info */}
            <div className="space-y-1">
              <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider block">
                {t("invoices.patient", "Patient")}
              </span>
              <div className="flex items-center gap-2">
                <UserIcon className="w-5 h-5 text-brand-500 fill-current shrink-0" />
                <div>
                  <h3 className="text-base font-bold text-gray-900 dark:text-white">
                    {invoice.patient?.full_name || invoice.patient_id}
                  </h3>
                  {invoice.patient?.phone && (
                    <p className="text-xs font-mono text-gray-500 dark:text-gray-400" dir="ltr">
                      {invoice.patient.phone}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Dates & Appointment Info */}
            <div className="space-y-1">
              <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider block">
                {t("invoices.dateIssued", "Date Issued")}
              </span>
              <div className="flex items-center gap-2">
                <CalenderIcon className="w-6 h-6 text-gray-400 fill-current" />
                <span className="text-sm font-medium text-gray-800 dark:text-gray-200">
                  {invoice.created_at ? formatDateTime(invoice.created_at) : "—"}
                </span>
              </div>
              {invoice.appointment_id && (
                <div className="text-xs text-brand-600 dark:text-brand-400 font-medium">
                  {t("invoices.linkedAppointment", "Linked Appointment")}:{" "}
                  <span dir="ltr">#{invoice.appointment_id.slice(0, 8)}</span>
                </div>
              )}
            </div>

            {/* Created By Staff */}
            <div className="space-y-1">
              <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider block">
                {t("invoices.createdBy", "Issued By")}
              </span>
              <p className="text-sm font-medium text-gray-800 dark:text-gray-200">
                {invoice.creator?.name || t("common.staffMember", "Clinic Staff")}
              </p>
            </div>
          </div>

          {/* Financial Summary KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
              <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase block mb-1">
                {t("invoices.totalAmount", "Total Amount")}
              </span>
              <span className="text-2xl font-bold font-mono text-gray-900 dark:text-white">
                {formatCurrency(invoice.total_amount)}
              </span>
            </div>

            <div className="p-5 rounded-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
              <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase block mb-1">
                {t("invoices.totalCollected", "Total Collected")}
              </span>
              <span className="text-2xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
                {formatCurrency(Math.max(0, invoicePaidAmount(invoice)))}
              </span>
            </div>

            <div className="p-5 rounded-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
              <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase block mb-1">
                {t("invoices.deductedAmount", "Deducted")}
              </span>
              <span className="text-2xl font-bold font-mono text-amber-600 dark:text-amber-400">
                {formatCurrency(
                  Math.max(
                    0,
                    invoice.deducted_amount ??
                      (invoice.payments || []).reduce((sum, payment) => sum + Number(payment.deduct_amount || 0), 0)
                  )
                )}
              </span>
            </div>

            {refundedTotal > 0 && (
              <div className="p-5 rounded-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
                <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase block mb-1">
                  {t("invoices.refundAmount", "Refunded")}
                </span>
                <span className="text-2xl font-bold font-mono text-violet-700 dark:text-violet-300">
                  {formatCurrency(refundedTotal)}
                </span>
              </div>
            )}

            <div className="p-5 rounded-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs">
              <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase block mb-1">
                {t("invoices.remainingAmount", "Outstanding")}
              </span>
              <span
                className={`text-2xl font-bold font-mono ${
                  hasRemaining
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-gray-900 dark:text-white"
                }`}
              >
                {formatCurrency(Math.max(0, Number(invoice.remaining_amount) || 0))}
              </span>
            </div>
          </div>

          <InvoiceRefundDueAlert invoice={invoice} />

          {(invoice.refunds?.length || invoice.status === "refunded") ? <InvoiceRefundDetails invoice={invoice} /> : null}

          {invoiceHasTreatment(invoice) ? (
            <InvoiceTreatmentSummary invoice={invoice} />
          ) : (
          <div className="rounded-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs overflow-hidden">
            <div className="p-5 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <span>{t("invoices.lineItems", "Services & Treatments Breakdown")}</span>
              </h3>
              <span className="text-xs text-gray-500 dark:text-gray-400">
                {invoice.items?.length || 0} {t("invoices.itemsCount", "item(s)")}
              </span>
            </div>

            <div className="dental-table-shell overflow-x-auto mx-5 mb-5">
              <table className="dental-table">
                <thead className="dental-table-head">
                  <tr>
                    <th className="dental-table-th">{t("invoices.serviceName", "Service / Treatment")}</th>
                    <th className="dental-table-th">{t("invoices.unitPrice", "Unit Price")}</th>
                    <th className="dental-table-th">{t("invoices.quantity", "Qty")}</th>
                    <th className="dental-table-th">{t("invoices.subtotal", "Subtotal")}</th>
                  </tr>
                </thead>
                <tbody>
                  {invoice.items && invoice.items.length > 0 ? (
                    invoice.items.map((item, rowIdx) => {
                      const isVisitFeeLine = Boolean(item.appointment_id);
                      const lineTitle = isVisitFeeLine
                        ? item.description || t("invoices.visitFee", "Visit fee")
                        : (locale === "ar"
                            ? item.patient_treatment?.template?.name_ar
                            : item.patient_treatment?.template?.name_en) ||
                          item.patient_treatment?.template?.name_en ||
                          item.patient_treatment?.template?.name_ar ||
                          item.description ||
                          t("invoices.customAmount", "Custom amount");

                      return (
                      <tr
                        key={item.id}
                        className={`dental-table-row ${rowIdx % 2 === 1 ? "dental-table-row-alt" : ""}`}
                      >
                        <td className="dental-table-td text-start">
                          <div className="flex flex-wrap items-center gap-2 font-semibold text-gray-900 dark:text-white">
                            <span>{lineTitle}</span>
                            {isVisitFeeLine ? (
                              <Badge color="light" size="sm">
                                {t("invoices.visitFee", "Visit fee")}
                              </Badge>
                            ) : null}
                          </div>
                          {item.description && !isVisitFeeLine && (
                            <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                              {item.description}
                            </div>
                          )}
                          {(() => {
                            const refunded = Math.max(0, Number(item.refunded_amount) || 0);
                            const subtotal = Math.max(0, Number(item.subtotal) || Number(item.price) * Number(item.quantity) || 0);
                            if (refunded <= 0) return null;
                            const label = refunded + 0.001 >= subtotal
                              ? t("refunds.fullyRefunded", "Refunded")
                              : t("refunds.partiallyRefunded", "Partially refunded");
                            return <div className="text-xs font-medium text-violet-700 dark:text-violet-300 mt-0.5">{label}</div>;
                          })()}
                        </td>
                        <td className="dental-table-td text-start font-mono">{formatCurrency(item.price)}</td>
                        <td className="dental-table-td text-start font-mono">{item.quantity}</td>
                        <td className="dental-table-td text-end font-semibold font-mono text-gray-800 dark:text-white">
                          {formatCurrency(Number(item.price) * Number(item.quantity))}
                        </td>
                      </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={4} className="p-6 text-center text-gray-400">
                        {t("invoices.noItems", "No item breakdown available.")}
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot className="bg-gray-50/70 dark:bg-gray-800/40 border-t border-gray-200 dark:border-gray-800">
                  <tr>
                    <td colSpan={3} className="p-4 text-end font-semibold text-gray-700 dark:text-gray-300">
                      {t("invoices.grandTotal", "Grand Total")}:
                    </td>
                    <td className="p-4 text-end font-bold font-mono text-base text-gray-900 dark:text-white">
                      {formatCurrency(invoice.total_amount)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
          )}

          {/* Payments History Section */}
          <div className="rounded-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xs overflow-hidden">
            <div className="p-5 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <span>{t("invoices.paymentHistory", "Recorded Payments")}</span>
              </h3>

              {hasRemaining && (
                <RoleGate permission="payment:create">
                  <button
                    type="button"
                    onClick={() => setIsPaymentOpen(true)}
                    className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 hover:underline print:hidden"
                  >
                    + {t("payments.recordPayment", "Record Payment")}
                  </button>
                </RoleGate>
              )}
            </div>

            <div className="p-5">
              {invoice.payments && invoice.payments.length > 0 ? (
                <div className="divide-y divide-gray-100 dark:divide-gray-800">
                  {invoice.payments.map((pmt) => (
                    <div
                      key={pmt.id}
                      className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-base font-bold font-mono text-gray-900 dark:text-white">
                          {formatCurrency(pmt.amount)}
                        </span>
                        <Badge color="info">
                          {getLabel("paymentMethod", pmt.method) || pmt.method}
                        </Badge>
                        {Number(pmt.deduct_amount) > 0 && (
                          <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                            {t("payments.deductInline", "Deduct")} {formatCurrency(pmt.deduct_amount)}
                            {pmt.deduct_reason ? ` · ${pmt.deduct_reason}` : ""}
                          </span>
                        )}
                        {pmt.notes && (
                          <span className="text-xs text-gray-500 dark:text-gray-400">
                            ({pmt.notes})
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-gray-400">
                        {formatDateTime(pmt.paid_at || pmt.created_at)}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-6 text-gray-500 dark:text-gray-400">
                  <p className="text-sm mb-2">{t("invoices.noPaymentsYet", "No payments recorded yet.")}</p>
                  {hasRemaining && (
                    <RoleGate permission="payment:create">
                      <button
                        type="button"
                        onClick={() => setIsPaymentOpen(true)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-md hover:bg-emerald-700 transition-colors print:hidden"
                      >
                        <DocsIcon className="w-3.5 h-3.5 fill-current" />
                        <span>{t("payments.recordPayment", "Record First Payment")}</span>
                      </button>
                    </RoleGate>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modals for Invoice Actions */}
      <InvoiceDeleteModal
        isOpen={isDeleteOpen}
        onClose={() => setIsDeleteOpen(false)}
        invoice={invoiceListItem}
        onSuccess={() => router.push("/invoices")}
      />

      <PaymentFormModal
        isOpen={isPaymentOpen}
        onClose={() => setIsPaymentOpen(false)}
        invoice={invoice}
        onSuccess={() => void fetchInvoice({ silent: true })}
      />

      <RefundFormModal
        isOpen={isRefundOpen}
        onClose={() => setIsRefundOpen(false)}
        invoice={invoice}
        mode={refundMode}
        onSuccess={() => void fetchInvoice({ silent: true })}
      />
    </div>
  );
};
