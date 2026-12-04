"use client";

import React, { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import Badge from "@/components/ui/badge/Badge";
import { MoneyAmountInput } from "@/features/payments/components/MoneyAmountInput";
import { paymentsApi } from "@/features/payments/api/paymentsApi";
import { snapMoneyAmount } from "@/features/payments/utils/moneyInput";
import { useEnumLabels, useLocale, usePermissions, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { queryKeys } from "@/lib/query/queryKeys";
import { NEW_ENTRY_PAYMENT_METHODS, type Appointment, type AppointmentStatus, type PaymentMethod } from "@/types";
import { SelectMenu } from "@/components/form/SelectMenu";

const COLLECTABLE_STATUSES: AppointmentStatus[] = ["checked_in", "in_progress", "completed"];

function visitFeeAmount(appointment: Appointment): number {
  const fee = appointment.fee;
  if (fee == null || fee === "") return 0;
  const amount = typeof fee === "number" ? fee : Number.parseFloat(String(fee));
  return Number.isFinite(amount) ? amount : 0;
}

export function showsVisitPayment(appointment: Appointment): boolean {
  if (appointment.status === "cancelled" || appointment.status === "no_show") return false;
  if (appointment.service?.category !== "visit") return false;
  return visitFeeAmount(appointment) > 0;
}

export const AppointmentVisitPayment: React.FC<{
  appointment: Appointment;
  onUpdated: () => void;
  onOpenInvoice: (invoiceId: string) => void;
}> = ({ appointment, onUpdated, onOpenInvoice }) => {
  const { t, formatCurrency } = useLocale();
  const { toast } = useToast();
  const { getLabel, getOptions } = useEnumLabels();
  const { canCreatePayment } = usePermissions();
  const queryClient = useQueryClient();
  const methodOptions = getOptions("paymentMethod", NEW_ENTRY_PAYMENT_METHODS);

  const billing = appointment.visit_billing ?? null;
  const remaining = billing ? Math.max(0, snapMoneyAmount(billing.remaining_amount)) : 0;
  const canCollect =
    canCreatePayment &&
    COLLECTABLE_STATUSES.includes(appointment.status) &&
    billing != null &&
    remaining > 0 &&
    billing.status !== "cancelled" &&
    billing.status !== "refunded";

  const [amount, setAmount] = useState(remaining);
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idempotencyKey = useRef(crypto.randomUUID());

  useEffect(() => {
    setAmount(remaining);
  }, [remaining, billing?.invoice_id]);

  useEffect(() => {
    if (!billing?.invoice_id) return;
    idempotencyKey.current = crypto.randomUUID();
    setError(null);
  }, [billing?.invoice_id]);

  if (!showsVisitPayment(appointment)) return null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!billing || !canCollect || busy) return;
    const next = snapMoneyAmount(amount);
    if (next <= 0) {
      setError(t("payments.amountOrDeductRequired", "Enter a payment amount or a deduct amount."));
      return;
    }
    if (next > remaining) {
      setError(t("appointments.visitPaymentOverRemaining", "Amount cannot be more than the balance due."));
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await paymentsApi.createPayment(billing.invoice_id, {
        amount: next,
        method,
        notes: notes.trim() || null,
      }, idempotencyKey.current);
      idempotencyKey.current = crypto.randomUUID();
      await queryClient.invalidateQueries({ queryKey: queryKeys.invoices.all });
      toast.success(t("payments.createSuccess", "Payment recorded successfully"));
      setNotes("");
      onUpdated();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("payments.paymentFailed", "Failed to record payment"));
      if (err instanceof ApiError && err.status === 409) {
        onUpdated();
      } else if (err instanceof ApiError && err.errors?.idempotency_key) {
        idempotencyKey.current = crypto.randomUUID();
      }
    } finally {
      setBusy(false);
    }
  };

  const checkedIn = COLLECTABLE_STATUSES.includes(appointment.status);

  return (
    <section
      className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-4 dark:border-emerald-900/40 dark:bg-emerald-950/20"
      data-testid="appointment-visit-payment"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-gray-900 dark:text-white">
            {t("appointments.visitPaymentTitle", "Visit payment")}
          </h4>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
            {formatCurrency(visitFeeAmount(appointment))}
          </p>
        </div>
        {billing && (
          <Badge color={remaining > 0 ? "warning" : "success"} size="sm">
            {getLabel("invoiceStatus", billing.status)}
          </Badge>
        )}
      </div>

      {!checkedIn && (
        <p className="mt-3 text-sm text-gray-700 dark:text-gray-300">
          {t(
            "appointments.visitPaymentCheckInHint",
            "Mark the patient as arrived. That opens the visit invoice so you can collect the fee here."
          )}
        </p>
      )}

      {checkedIn && !billing && (
        <p className="mt-3 text-sm text-amber-800 dark:text-amber-200" data-testid="appointment-visit-payment-missing">
          {t(
            "appointments.visitPaymentMissingInvoice",
            "The visit invoice is not ready yet. Check the patient in, then reopen this appointment."
          )}
        </p>
      )}

      {billing && remaining <= 0 && billing.status !== "cancelled" && (
        <p className="mt-3 text-sm font-medium text-emerald-800 dark:text-emerald-200" data-testid="appointment-visit-payment-paid">
          {t("appointments.visitPaymentPaid", "Visit fee paid")}
          {billing.paid_amount > 0 ? ` · ${formatCurrency(billing.paid_amount)}` : ""}
        </p>
      )}

      {billing && remaining > 0 && (
        <p className="mt-3 text-sm text-gray-700 dark:text-gray-200">
          {t("appointments.visitPaymentDue", "Due now")}:{" "}
          <span className="font-semibold">{formatCurrency(remaining)}</span>
          {billing.paid_amount > 0 && (
            <span className="ms-2 text-xs text-gray-500">
              {t("appointments.visitPaymentPartial", "Paid {paid} of {total}")
                .replace("{paid}", formatCurrency(billing.paid_amount))
                .replace("{total}", formatCurrency(billing.total_amount))}
            </span>
          )}
        </p>
      )}

      {canCollect && (
        <form onSubmit={(event) => void submit(event)} className="mt-3 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold text-gray-500">
                {t("payments.amount", "Payment Amount")}
              </span>
              <MoneyAmountInput
                required
                value={amount}
                onChange={(value) => setAmount(Math.min(remaining, Math.max(0, value)))}
                className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm dark:border-gray-800 dark:bg-gray-900"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold text-gray-500">
                {t("payments.method", "Payment Method")}
              </span>
              <SelectMenu
                value={method}
                onChange={(next) => setMethod(next as PaymentMethod)}
                options={methodOptions.map((option) => ({ value: option.value, label: option.label }))}
              />
            </label>
          </div>
          <input
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder={t("payments.notesPlaceholder", "Transaction ID, check number, or payment reference...")}
            className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm dark:border-gray-800 dark:bg-gray-900"
          />
          <FormErrorAlert message={error} />
          <button
            type="submit"
            disabled={busy}
            data-testid="appointment-visit-payment-submit"
            className="inline-flex items-center justify-center rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {busy ? t("common.saving", "Saving...") : t("appointments.visitPaymentCollect", "Collect payment")}
          </button>
        </form>
      )}

      {billing && (
        <button
          type="button"
          onClick={() => onOpenInvoice(billing.invoice_id)}
          className="mt-3 text-xs font-semibold text-brand-700 hover:text-brand-800 dark:text-brand-300"
        >
          {t("appointments.visitPaymentOpenInvoice", "Open invoice")}
        </button>
      )}
    </section>
  );
};
