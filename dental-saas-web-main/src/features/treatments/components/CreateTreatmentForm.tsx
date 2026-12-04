"use client";

import React, { useEffect, useState } from "react";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import { ToothSelect } from "@/features/odontogram/components/ToothSelect";
import { formatChartToothLabel } from "@/features/odontogram/utils/toothNames";
import { patientTreatmentsApi } from "@/features/treatments/api/treatmentsApi";
import { ServiceSelect } from "@/features/treatments/components/ServiceSelect";
import { invalidateAfterTreatmentChange } from "@/features/treatments/utils/invalidateAfterTreatmentChange";
import { requiresAppointmentToAddTreatment } from "@/lib/treatmentUiRbac";
import { useLocale, usePermissions, useRole, useToast } from "@/hooks";
import { useQueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";
import { parseWholeUnitAmount, toWholeUnitAmount, wholeUnitMoneyInputProps } from "@/lib/wholeUnitMoneyInput";
import { TreatmentTemplate } from "@/types";

export type CreateTreatmentEntryPoint = "odontogram" | "patient";

interface CreateTreatmentFormProps {
  patientId: string;
  entryPoint: CreateTreatmentEntryPoint;
  initialToothNumbers?: string[];
  appointmentId?: string | null;
  onSuccess: () => void;
  onCancel?: () => void;
  submitLabel?: string;
}

export const CreateTreatmentForm: React.FC<CreateTreatmentFormProps> = ({
  patientId,
  entryPoint,
  initialToothNumbers = [],
  appointmentId,
  onSuccess,
  onCancel,
  submitLabel,
}) => {
  const { t, formatCurrency } = useLocale();
  const { toast } = useToast();
  const { role } = useRole();
  const { canChangePrice: canEditPrice } = usePermissions();
  const queryClient = useQueryClient();
  const needsAppointment = requiresAppointmentToAddTreatment(role);

  const [toothDraft, setToothDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const [serviceId, setServiceId] = useState("");
  const [selectedTemplate, setSelectedTemplate] = useState<TreatmentTemplate | null>(null);
  const [teeth, setTeeth] = useState<string[]>([...initialToothNumbers]);
  const [unitPrice, setUnitPrice] = useState<number | "">("");

  const initialTeethKey = initialToothNumbers.join(",");

  useEffect(() => {
    setTeeth([...initialToothNumbers]);
    // initialTeethKey captures tooth list content; avoid `initialToothNumbers` in deps (default [] is new each render).
  }, [patientId, initialTeethKey]);

  useEffect(() => {
    if (!selectedTemplate) return;
    setUnitPrice(selectedTemplate.default_price);
  }, [selectedTemplate]);

  const templateScope = selectedTemplate?.scope ?? "tooth";

  const blocked = needsAppointment && !appointmentId;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (blocked) return;
    if (!serviceId) {
      toast.error(t("services.selectService", "Select a service"));
      return;
    }
    if (templateScope === "tooth" && teeth.length < 1) {
      toast.error(t("treatments.teethRequired", "Select at least one tooth"));
      return;
    }

    setSaving(true);
    setGeneralError(null);
    setFieldErrors({});
    try {
      const created = await patientTreatmentsApi.createPatientTreatment(patientId, {
        service_id: serviceId,
        tooth_numbers: templateScope === "tooth" ? teeth : undefined,
        agreed_price: toWholeUnitAmount(
          typeof unitPrice === "number" ? unitPrice : selectedTemplate?.default_price ?? 0
        ),
        appointment_id: appointmentId || undefined,
        scope_detail: null,
      });
      await invalidateAfterTreatmentChange(queryClient, { patientId, treatmentId: created.id });
      toast.success(t("patientProfile.treatmentCreated", "Treatment recommendation created"));
      onSuccess();
    } catch (err) {
      if (err instanceof ApiError) {
        setGeneralError(err.message);
        if (err.errors) setFieldErrors(err.errors);
      } else {
        setGeneralError(t("patientProfile.createFailed", "Failed to create treatment"));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <FormErrorAlert message={generalError} errors={fieldErrors} />
      {blocked && (
        <p className="text-sm text-amber-700 dark:text-amber-300">
          {t("odontogram.addTreatmentNeedsAppointment", "Open this from an appointment to add a treatment")}
        </p>
      )}

      {entryPoint === "patient" && templateScope === "tooth" && initialToothNumbers.length === 0 && (
        <FormField label={t("patientProfile.teeth", "Teeth")} required>
          <ToothSelect
            value={toothDraft}
            onChange={(tNum) => {
              if (!tNum) return;
              if (teeth.includes(tNum)) return;
              setTeeth([...teeth, tNum]);
              setToothDraft("");
            }}
            placeholder={t("patientProfile.addTooth", "Add a tooth...")}
          />
          <div className="mt-2 flex flex-wrap gap-1">
            {teeth.map((number) => (
              <button
                key={number}
                type="button"
                onClick={() => setTeeth(teeth.filter((n) => n !== number))}
                className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] dark:bg-gray-800"
              >
                {formatChartToothLabel(number)} ×
              </button>
            ))}
          </div>
        </FormField>
      )}

      <ServiceSelect
        kind="clinical"
        required
        disabled={blocked}
        value={serviceId}
        onChange={(id, service) => {
          setServiceId(id);
          setSelectedTemplate(service);
        }}
      />

      {templateScope === "tooth" && (
        <div className="rounded-lg border border-gray-100 bg-gray-50/80 px-3 py-2 text-sm dark:border-gray-800 dark:bg-gray-900/40">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-gray-600 dark:text-gray-300">{t("treatments.unitPrice", "Unit price")}</span>
            {canEditPrice ? (
              <input
                {...wholeUnitMoneyInputProps}
                dir="ltr"
                value={unitPrice}
                onChange={(event) => setUnitPrice(parseWholeUnitAmount(event.target.value))}
                className="h-8 w-28 rounded-lg border border-gray-200 px-2 text-end font-mono text-sm dark:border-gray-700 dark:bg-gray-900"
              />
            ) : (
              <span className="font-mono font-semibold">{formatCurrency(typeof unitPrice === "number" ? unitPrice : 0)}</span>
            )}
          </div>
        </div>
      )}

      <div className="flex justify-end gap-3 border-t border-gray-100 pt-4 dark:border-gray-800">
        {onCancel && (
          <button type="button" onClick={onCancel} className="rounded-lg bg-gray-100 px-4 py-2 text-sm dark:bg-gray-800">
            {t("common.cancel", "Cancel")}
          </button>
        )}
        <button
          type="submit"
          disabled={saving || blocked}
          className="rounded-lg bg-brand-500 px-5 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {saving ? t("common.saving", "Saving...") : submitLabel || t("patientProfile.saveRecommendation", "Save Recommendation")}
        </button>
      </div>
    </form>
  );
};
