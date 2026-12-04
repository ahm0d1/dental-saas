"use client";

import React, { useEffect, useState } from "react";
import { PatientTreatment } from "@/types";
import { patientTreatmentsApi } from "@/features/treatments/api/treatmentsApi";
import { clinicalStatusOf } from "@/features/treatments/utils/toothTreatmentStatus";
import { useLocale } from "@/hooks";
import Checkbox from "@/components/form/input/Checkbox";
import { formatChartToothLabel } from "@/features/odontogram/utils/toothNames";

interface AppointmentTreatmentPickerProps {
  patientId: string;
  value: string[];
  onChange: (ids: string[]) => void;
}

export const AppointmentTreatmentPicker: React.FC<AppointmentTreatmentPickerProps> = ({
  patientId,
  value,
  onChange,
}) => {
  const { t, locale } = useLocale();
  const [treatments, setTreatments] = useState<PatientTreatment[]>([]);

  useEffect(() => {
    if (!patientId) {
      setTreatments([]);
      return;
    }

    patientTreatmentsApi
      .getPatientTreatments(patientId, { per_page: 100 })
      .then((result) => {
        const open = result.items.filter((treatment) => {
          const status = clinicalStatusOf(treatment);
          return status === "planned" || status === "in_progress" || status === "on_hold";
        });
        setTreatments(open);
      })
      .catch(() => setTreatments([]));
  }, [patientId]);

  if (!patientId || treatments.length === 0) {
    return null;
  }

  const toggle = (id: string) => {
    onChange(value.includes(id) ? value.filter((item) => item !== id) : [...value, id]);
  };

  return (
    <div className="rounded-lg border border-gray-200 p-3 dark:border-gray-800">
      <p className="mb-2 text-xs font-semibold text-gray-500">
        {t("appointments.linkTreatments", "Link open treatments (optional)")}
      </p>
      <div className="space-y-1.5">
        {treatments.map((treatment) => {
          const teeth = treatment.tooth_numbers || [];
          const status = clinicalStatusOf(treatment);
          const treatmentName =
            (locale === "ar" ? treatment.template?.name_ar : treatment.template?.name_en) ||
            treatment.template?.name_en ||
            treatment.template?.name_ar ||
            t("appointments.linkedTreatment", "Treatment");
          const statusLabel = t(
            `odontogram.clinicalStatus.${status}`,
            status.replaceAll("_", " ")
          );

          return (
            <label key={treatment.id} className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
              <Checkbox
                checked={value.includes(treatment.id)}
                onChange={() => toggle(treatment.id)}
              />
              <span>
                {treatmentName}
                {teeth.length ? ` (${teeth.map((n) => formatChartToothLabel(n)).join(", ")})` : ""}
                <span className="ms-1 text-[11px] text-gray-400">{statusLabel}</span>
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
};
