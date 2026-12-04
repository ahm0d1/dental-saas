"use client";

import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import Badge from "@/components/ui/badge/Badge";
import { TreatmentToothInlineRow } from "@/features/treatments/components/TreatmentToothInlineRow";
import { WholeMouthStatusActions } from "@/features/treatments/components/WholeMouthStatusActions";
import { patientTreatmentsApi } from "@/features/treatments/api/treatmentsApi";
import { pickLocalizedTreatmentName } from "@/features/treatments/utils/localizedTreatmentName";
import { displayTotalPrice, treatmentTeethList } from "@/features/treatments/utils/treatmentFormUtils";
import { invalidateAfterTreatmentChange } from "@/features/treatments/utils/invalidateAfterTreatmentChange";
import { clinicalStatusOf } from "@/features/treatments/utils/toothTreatmentStatus";
import { useLocale, usePermissions, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { parseWholeUnitAmount, toWholeUnitAmount, wholeUnitMoneyInputProps } from "@/lib/wholeUnitMoneyInput";
import type { PatientTreatment } from "@/types";
import { formatChartToothLabel } from "@/features/odontogram/utils/toothNames";

interface PlannedTreatmentsSectionProps {
  patientId: string;
  title: string;
  treatments: PatientTreatment[];
  onRefresh: () => void | Promise<void>;
}

function treatmentScope(treatment: PatientTreatment): string {
  return treatment.scope || treatment.template?.scope || "tooth";
}

export const PlannedTreatmentsSection: React.FC<PlannedTreatmentsSectionProps> = ({
  patientId,
  title,
  treatments,
  onRefresh,
}) => {
  const { t, locale, formatCurrency } = useLocale();

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-xs dark:border-gray-800 dark:bg-gray-900">
      <h2 className="mb-4 text-base font-bold text-gray-900 dark:text-white">{title}</h2>
      {treatments.length === 0 ? (
        <p className="text-xs italic text-gray-500 py-2">
          {t("patientProfile.noTreatmentsInSection", "No treatments in this section.")}
        </p>
      ) : (
        <div className="space-y-3">
          {treatments.map((treatment) => {
            const name = treatment.template
              ? pickLocalizedTreatmentName(treatment.template, locale)
              : treatment.diagnosis || t("odontogram.treatment", "Treatment");
            const clinical = clinicalStatusOf(treatment);
            const teeth = treatmentTeethList(treatment);
            const nonTooth = treatmentScope(treatment) !== "tooth";

            return (
              <article
                key={treatment.id}
                className="rounded-lg border border-gray-100 p-3 dark:border-gray-800"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold text-gray-900 dark:text-white">{name}</h3>
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      {nonTooth ? (
                        <span className="rounded-md border border-brand-100 bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700 dark:border-brand-900 dark:bg-brand-950 dark:text-brand-300">
                          {t("treatments.wholeMouth", "Whole mouth")}
                        </span>
                      ) : (
                        teeth.map((tooth) => (
                          <span
                            key={tooth.tooth_number}
                            className="rounded-md border border-brand-100 bg-brand-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-brand-700 dark:border-brand-900 dark:bg-brand-950 dark:text-brand-300"
                          >
                            {formatChartToothLabel(tooth.tooth_number)}
                          </span>
                        ))
                      )}
                      <span className="text-[11px] text-gray-500">
                        {(treatment.sessions || []).length} {t("odontogram.visitsFinished", "visits")}
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <Badge size="sm" color="light">
                      {t(`odontogram.clinicalStatus.${clinical}`, clinical.replaceAll("_", " "))}
                    </Badge>
                    {nonTooth ? (
                      <WholeMouthPlannedActions
                        patientId={patientId}
                        treatment={treatment}
                        onRefresh={onRefresh}
                      />
                    ) : (
                      <span className="font-mono text-xs font-semibold text-gray-700 dark:text-gray-300">
                        {formatCurrency(displayTotalPrice(treatment))}
                      </span>
                    )}
                  </div>
                </div>
                {!nonTooth && (
                  <ul className="space-y-1">
                    {teeth.map((tooth) => (
                      <TreatmentToothInlineRow
                        key={`${treatment.id}-${tooth.tooth_number}`}
                        patientId={patientId}
                        treatmentId={treatment.id}
                        toothNumber={tooth.tooth_number}
                        serviceLabel={name}
                        status={tooth.status}
                        price={Number(tooth.price)}
                        compact
                        invoiceId={treatment.invoice_id}
                        invoiceStatus={treatment.invoice_status}
                        onUpdated={onRefresh}
                      />
                    ))}
                  </ul>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};

function WholeMouthPlannedActions({
  patientId,
  treatment,
  onRefresh,
}: {
  patientId: string;
  treatment: PatientTreatment;
  onRefresh: () => void | Promise<void>;
}) {
  const { t, formatCurrency } = useLocale();
  const { toast } = useToast();
  const { canChangePrice: changePrice } = usePermissions();
  const queryClient = useQueryClient();
  const clinical = clinicalStatusOf(treatment);
  const priceLocked = clinical === "completed";
  const [draft, setDraft] = useState(() => String(toWholeUnitAmount(Number(treatment.agreed_price))));
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    await invalidateAfterTreatmentChange(queryClient, { patientId, treatmentId: treatment.id });
    await onRefresh();
  };

  const savePrice = async () => {
    if (priceLocked || !changePrice) return;
    const next = parseWholeUnitAmount(draft);
    if (next === toWholeUnitAmount(Number(treatment.agreed_price))) return;
    setBusy(true);
    try {
      await patientTreatmentsApi.updateTreatment(treatment.id, { agreed_price: next });
      await refresh();
    } catch (err) {
      setDraft(String(toWholeUnitAmount(Number(treatment.agreed_price))));
      toast.error(err instanceof ApiError ? err.message : t("patientProfile.updateFailed", "Failed to update treatment"));
    } finally {
      setBusy(false);
    }
  };

  const onLifecycleSuccess = async () => {
    toast.success(t("patientProfile.statusUpdated", "Treatment status updated"));
    await refresh();
  };

  return (
    <div className="flex flex-col items-end gap-1">
      {changePrice && !priceLocked ? (
        <input
          {...wholeUnitMoneyInputProps}
          dir="ltr"
          disabled={busy}
          value={draft}
          aria-label={t("treatments.price", "Price")}
          onChange={(event) => setDraft(event.target.value.replace(/[^\d]/g, ""))}
          onBlur={() => void savePrice()}
          className="h-7 w-24 rounded border border-gray-200 px-1 text-end font-mono text-xs dark:border-gray-700 dark:bg-gray-900"
        />
      ) : (
        <span className="font-mono text-xs font-semibold text-gray-700 dark:text-gray-300">
          {formatCurrency(displayTotalPrice(treatment))}
        </span>
      )}
      <WholeMouthStatusActions
        patientId={patientId}
        treatmentId={treatment.id}
        clinicalStatus={clinical}
        onSuccess={onLifecycleSuccess}
      />
    </div>
  );
}
