"use client";

import React from "react";
import { Invoice, PatientTreatment } from "@/types";
import { useLocale } from "@/hooks";
import { formatChartToothLabel } from "@/features/odontogram/utils/toothNames";

function treatmentFromInvoice(invoice: Invoice): PatientTreatment | null {
  const item = invoice.items?.find((entry) => entry.patient_treatment || entry.patient_treatment_id);
  return item?.patient_treatment || null;
}

export function invoiceHasTreatment(invoice: Invoice): boolean {
  return Boolean(treatmentFromInvoice(invoice) || invoice.items?.some((item) => item.patient_treatment_id));
}

export const InvoiceTreatmentSummary: React.FC<{ invoice: Invoice }> = ({ invoice }) => {
  const { t, formatCurrency, locale } = useLocale();
  const treatment = treatmentFromInvoice(invoice);
  const teeth = treatment?.tooth_numbers || [];
  const name =
    (locale === "ar" ? treatment?.template?.name_ar : treatment?.template?.name_en) ||
    treatment?.template?.name_en ||
    treatment?.template?.name_ar ||
    invoice.items?.find((item) => item.description)?.description ||
    t("invoices.treatment", "Treatment");

  const clinicalStatusLabel = (status: string) =>
    t(`odontogram.clinicalStatus.${status}`, status.replaceAll("_", " "));

  const dentistName = treatment?.dentist?.name || treatment?.doctor?.name;

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
      <h4 className="text-sm font-bold text-gray-900 dark:text-white">
        {t("invoices.treatmentSummary", "Treatment Summary")}
      </h4>
      <p className="mt-1 text-sm font-semibold text-gray-800 dark:text-gray-100">{name}</p>
      <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
        {teeth.length > 0 && (
          <div>
            <dt className="font-semibold uppercase tracking-wide text-gray-400">
              {t("invoices.teethLabel", "Teeth")}
            </dt>
            <dd className="mt-0.5 font-medium text-gray-800 dark:text-gray-100">
              {teeth.map((n) => formatChartToothLabel(n)).join(", ")}
            </dd>
          </div>
        )}
        {treatment?.clinical_status && (
          <div>
            <dt className="font-semibold uppercase tracking-wide text-gray-400">
              {t("invoices.clinicalStatusLabel", "Status")}
            </dt>
            <dd className="mt-0.5 font-medium text-gray-800 dark:text-gray-100">
              {clinicalStatusLabel(String(treatment.clinical_status))}
            </dd>
          </div>
        )}
        {treatment?.agreed_price != null && (
          <div>
            <dt className="font-semibold uppercase tracking-wide text-gray-400">
              {t("invoices.agreedPriceLabel", "Price")}
            </dt>
            <dd className="mt-0.5 font-mono font-medium text-gray-800 dark:text-gray-100">
              {formatCurrency(treatment.agreed_price)}
            </dd>
          </div>
        )}
        {dentistName && (
          <div>
            <dt className="font-semibold uppercase tracking-wide text-gray-400">
              {t("toothChart.dentist", "Dentist")}
            </dt>
            <dd className="mt-0.5 font-medium text-gray-800 dark:text-gray-100">{dentistName}</dd>
          </div>
        )}
        {treatment?.diagnosis?.trim() && (
          <div className="sm:col-span-2">
            <dt className="font-semibold uppercase tracking-wide text-gray-400">
              {t("patientProfile.diagnosis", "Diagnosis")}
            </dt>
            <dd className="mt-0.5 text-gray-700 dark:text-gray-200">{treatment.diagnosis}</dd>
          </div>
        )}
      </dl>
    </div>
  );
};
