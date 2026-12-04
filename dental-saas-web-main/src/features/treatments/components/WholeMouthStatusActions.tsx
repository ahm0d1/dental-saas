"use client";

import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { patientTreatmentsApi } from "@/features/treatments/api/treatmentsApi";
import { invalidateAfterTreatmentChange } from "@/features/treatments/utils/invalidateAfterTreatmentChange";
import { useLocale, useRole } from "@/hooks";
import { ApiError } from "@/lib/api";
import { canManageTreatmentStatus } from "@/lib/treatmentUiRbac";
import type { PatientTreatmentStatus } from "@/types";

export interface WholeMouthStatusActionsProps {
  patientId: string;
  treatmentId: string;
  clinicalStatus: PatientTreatmentStatus;
  onSuccess?: () => void | Promise<void>;
}

export const WholeMouthStatusActions: React.FC<WholeMouthStatusActionsProps> = ({
  patientId,
  treatmentId,
  clinicalStatus,
  onSuccess,
}) => {
  const { t } = useLocale();
  const { role } = useRole();
  const queryClient = useQueryClient();
  const manageStatus = canManageTreatmentStatus(role);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!manageStatus || clinicalStatus === "cancelled" || clinicalStatus === "failed") {
    return null;
  }

  const patchClinicalStatus = async (next: "in_progress" | "completed") => {
    setBusy(true);
    setError(null);
    try {
      await patientTreatmentsApi.updateClinicalStatus(treatmentId, { clinical_status: next });
      await invalidateAfterTreatmentChange(queryClient, { patientId, treatmentId });
      await onSuccess?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("patientProfile.updateFailed", "Failed to update treatment"));
    } finally {
      setBusy(false);
    }
  };

  let button: React.ReactNode = null;
  if (clinicalStatus === "planned") {
    button = (
      <button
        type="button"
        disabled={busy}
        onClick={(event) => {
          event.stopPropagation();
          void patchClinicalStatus("in_progress");
        }}
        className="inline-flex items-center rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-amber-600 disabled:opacity-50"
      >
        {t("treatments.start", "Start")}
      </button>
    );
  } else if (clinicalStatus === "in_progress") {
    button = (
      <button
        type="button"
        disabled={busy}
        onClick={(event) => {
          event.stopPropagation();
          void patchClinicalStatus("completed");
        }}
        className="inline-flex items-center rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
      >
        {t("treatments.done", "Done")}
      </button>
    );
  } else if (clinicalStatus === "completed") {
    button = (
      <button
        type="button"
        disabled={busy}
        onClick={(event) => {
          event.stopPropagation();
          void patchClinicalStatus("in_progress");
        }}
        className="inline-flex items-center rounded-lg border border-brand-200 bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-100 disabled:opacity-50 dark:border-brand-800 dark:bg-brand-950 dark:text-brand-200"
      >
        {t("treatments.reopen", "Reopen")}
      </button>
    );
  }

  if (!button) return null;

  return (
    <div className="flex flex-col items-start gap-0.5">
      {button}
      {error ? <span className="max-w-[12rem] text-[10px] text-rose-600 dark:text-rose-400">{error}</span> : null}
    </div>
  );
};
