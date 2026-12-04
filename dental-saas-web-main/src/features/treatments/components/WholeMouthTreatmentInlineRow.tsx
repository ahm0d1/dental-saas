"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import Badge from "@/components/ui/badge/Badge";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import { patientTreatmentsApi } from "@/features/treatments/api/treatmentsApi";
import { translateApiFieldErrors } from "@/features/treatments/utils/translateApiFieldErrors";
import { invalidateAfterTreatmentChange } from "@/features/treatments/utils/invalidateAfterTreatmentChange";
import { wholeMouthClinicalBadgeColor } from "@/features/treatments/utils/wholeMouthTreatments";
import { WholeMouthStatusActions } from "@/features/treatments/components/WholeMouthStatusActions";
import { clinicalStatusOf } from "@/features/treatments/utils/toothTreatmentStatus";
import { displayTotalPrice } from "@/features/treatments/utils/treatmentFormUtils";
import { useLocale, usePermissions } from "@/hooks";
import { ApiError } from "@/lib/api";
import { parseWholeUnitAmount, toWholeUnitAmount, wholeUnitMoneyInputProps } from "@/lib/wholeUnitMoneyInput";
import type { PatientTreatment, PatientTreatmentStatus } from "@/types";

const statusAccent: Partial<Record<PatientTreatmentStatus, string>> = {
  planned: "border-s-sky-400",
  in_progress: "border-s-amber-400",
  on_hold: "border-s-amber-300",
  completed: "border-s-emerald-500",
};

export interface WholeMouthTreatmentInlineRowProps {
  patientId: string;
  treatment: PatientTreatment;
  serviceLabel: string;
  onOpenInvoice?: (invoiceId: string) => void;
  onUpdated?: () => void | Promise<void>;
}

export const WholeMouthTreatmentInlineRow: React.FC<WholeMouthTreatmentInlineRowProps> = ({
  patientId,
  treatment,
  serviceLabel,
  onOpenInvoice,
  onUpdated,
}) => {
  const { t, formatCurrency, formatDate } = useLocale();
  const { canChangePrice } = usePermissions();
  const queryClient = useQueryClient();
  const clinical = clinicalStatusOf(treatment);
  const priceLocked = clinical === "completed";
  const invoiceFullyPaid = treatment.invoice_status === "paid";
  const paidPricingTitle = t(
    "treatments.errors.paidInvoicePricingLocked",
    "Cannot change treatment pricing while its invoice is fully paid.",
  );
  const priceEditable = canChangePrice && !priceLocked;

  const [draft, setDraft] = useState(() => String(toWholeUnitAmount(Number(treatment.agreed_price))));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [repriceOpen, setRepriceOpen] = useState(false);

  useEffect(() => {
    setDraft(String(toWholeUnitAmount(Number(treatment.agreed_price))));
    setRepriceOpen(false);
  }, [treatment.agreed_price, treatment.id]);

  const refresh = async () => {
    await invalidateAfterTreatmentChange(queryClient, { patientId, treatmentId: treatment.id });
    await onUpdated?.();
  };

  const savePrice = async () => {
    if (!priceEditable || busy || invoiceFullyPaid) return;
    if (draft.trim() === "") return;
    const next = parseWholeUnitAmount(draft);
    if (next === toWholeUnitAmount(Number(treatment.agreed_price))) {
      setRepriceOpen(false);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await patientTreatmentsApi.updateTreatment(treatment.id, { agreed_price: next });
      await refresh();
      setRepriceOpen(false);
    } catch (err) {
      setDraft(String(toWholeUnitAmount(Number(treatment.agreed_price))));
      if (err instanceof ApiError) {
        const translated = translateApiFieldErrors(err.errors, t);
        setError(translated?.invoice?.[0] ?? err.message);
      } else {
        setError(t("patientProfile.updateFailed", "Failed to update treatment"));
      }
    } finally {
      setBusy(false);
    }
  };

  const cancelReprice = () => {
    setDraft(String(toWholeUnitAmount(Number(treatment.agreed_price))));
    setRepriceOpen(false);
  };

  const displayPrice = displayTotalPrice(treatment);
  const dentistName = treatment.dentist?.name?.trim() || treatment.doctor?.name?.trim() || null;
  const endedLabel = treatment.completed_at
    ? formatDate(treatment.completed_at)
    : clinical === "completed"
      ? "—"
      : t("odontogram.notEndedYet", "Not finished yet");
  const invoiceId = treatment.invoice_id ?? null;

  const priceControl = !priceEditable ? (
    <span className="font-mono text-xs font-semibold text-gray-800 dark:text-gray-100">
      {formatCurrency(displayPrice)}
    </span>
  ) : repriceOpen ? (
    <div className="space-y-2">
      <input
        {...wholeUnitMoneyInputProps}
        dir="ltr"
        disabled={busy || invoiceFullyPaid}
        title={invoiceFullyPaid ? paidPricingTitle : undefined}
        value={draft}
        aria-label={t("treatments.price", "Price")}
        onChange={(event) => setDraft(event.target.value.replace(/[^\d]/g, ""))}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            void savePrice();
          }
          if (event.key === "Escape") {
            event.preventDefault();
            cancelReprice();
          }
        }}
        className="h-7 w-20 rounded border border-gray-200 px-1 text-end font-mono text-xs dark:border-gray-700 dark:bg-gray-900"
        autoFocus
      />
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          disabled={busy || invoiceFullyPaid}
          onClick={() => void savePrice()}
          className="rounded-lg bg-brand-500 px-2 py-1 text-[11px] font-semibold text-white hover:bg-brand-600 disabled:opacity-50"
        >
          {t("treatments.savePrice", "Save price")}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={cancelReprice}
          className="rounded-lg border border-gray-200 px-2 py-1 text-[11px] font-medium text-gray-600 dark:border-gray-700 dark:text-gray-300"
        >
          {t("treatments.cancelReprice", "Cancel")}
        </button>
      </div>
    </div>
  ) : (
    <div className="flex flex-wrap items-center gap-2">
      <span className="font-mono text-xs font-semibold text-gray-800 dark:text-gray-100">
        {formatCurrency(displayPrice)}
      </span>
      <button
        type="button"
        disabled={busy || invoiceFullyPaid}
        title={invoiceFullyPaid ? paidPricingTitle : undefined}
        onClick={() => {
          if (invoiceFullyPaid) return;
          setRepriceOpen(true);
        }}
        className="rounded-lg border border-brand-200 bg-brand-50 px-2 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-100 disabled:opacity-50 dark:border-brand-800 dark:bg-brand-950/40 dark:text-brand-200"
      >
        {t("treatments.reprice", "Reprice")}
      </button>
    </div>
  );

  return (
    <li
      data-testid={`whole-mouth-treatment-row-${treatment.id}`}
      className={`rounded-md border border-gray-200 border-s-4 bg-white px-2.5 py-2 shadow-xs dark:border-gray-800 dark:bg-gray-900 ${
        statusAccent[clinical] ?? "border-s-gray-300"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-gray-900 dark:text-white">{serviceLabel}</div>
          <div className="mt-0.5">
            <Badge size="sm" color={wholeMouthClinicalBadgeColor(clinical)}>
              {t(`odontogram.clinicalStatus.${clinical}`, clinical.replaceAll("_", " "))}
            </Badge>
          </div>
        </div>
        <WholeMouthStatusActions
          patientId={patientId}
          treatmentId={treatment.id}
          clinicalStatus={clinical}
          onSuccess={refresh}
        />
      </div>

      <dl className="mt-2 grid grid-cols-2 gap-1.5 text-xs">
        <div className="rounded-md bg-gray-50 px-2 py-1.5 dark:bg-gray-800/60">
          <dt className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">
            {t("odontogram.treatingDoctor", "Doctor")}
          </dt>
          <dd className="mt-0.5 font-medium text-gray-800 dark:text-gray-100">
            {dentistName || t("odontogram.noDoctorAssigned", "No doctor assigned")}
          </dd>
        </div>
        <div className="rounded-md bg-gray-50 px-2 py-1.5 dark:bg-gray-800/60">
          <dt className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">
            {t("odontogram.endedOn", "Ended")}
          </dt>
          <dd className="mt-0.5 font-medium text-gray-800 dark:text-gray-100">{endedLabel}</dd>
        </div>
      </dl>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-2 dark:border-gray-800">
        {priceControl}
        {invoiceId &&
          (onOpenInvoice ? (
            <button
              type="button"
              onClick={() => onOpenInvoice(invoiceId)}
              className="inline-flex items-center rounded-lg border border-brand-100 bg-brand-50 px-2.5 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-100 dark:border-brand-900 dark:bg-brand-950/40 dark:text-brand-300"
            >
              {t("patientProfile.invoice", "Invoice")}
            </button>
          ) : (
            <Link
              href={`/invoices/${invoiceId}`}
              className="inline-flex items-center rounded-lg border border-brand-100 bg-brand-50 px-2.5 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-100 dark:border-brand-900 dark:bg-brand-950/40 dark:text-brand-300"
            >
              {t("patientProfile.invoice", "Invoice")}
            </Link>
          ))}
      </div>
      <FormErrorAlert message={error} />
    </li>
  );
};
