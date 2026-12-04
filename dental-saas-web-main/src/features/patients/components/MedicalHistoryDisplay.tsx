"use client";

import React, { useMemo } from "react";
import { useLocale } from "@/hooks";
import {
  localizeStoredItem,
  PREDEFINED_ALLERGIES,
  PREDEFINED_CONDITIONS,
  parseMedicalHistory,
} from "./MedicalHistoryInput";

type MedicalHistoryDisplayProps = {
  medicalHistory: unknown;
  restricted?: boolean;
  className?: string;
};

export function MedicalHistoryDisplay({
  medicalHistory,
  restricted = false,
  className = "",
}: MedicalHistoryDisplayProps) {
  const { t } = useLocale();

  const parsed = useMemo(
    () => (medicalHistory ? parseMedicalHistory(medicalHistory) : null),
    [medicalHistory]
  );

  if (restricted) {
    return (
      <p className="text-sm text-gray-500 dark:text-gray-400 italic">
        {t(
          "patients.restrictedMedicalHistory",
          "Medical history details are restricted to Doctors & Owners."
        )}
      </p>
    );
  }

  const allergies = parsed?.allergies ?? [];
  const conditions = parsed?.selectedConditions ?? [];
  const otherCondition =
    parsed?.hasOtherCondition && parsed.otherConditionText.trim()
      ? parsed.otherConditionText.trim()
      : "";

  const localizedAllergies = allergies.map((a) =>
    localizeStoredItem(a, PREDEFINED_ALLERGIES, t)
  );
  const localizedConditions = conditions.map((c) =>
    localizeStoredItem(c, PREDEFINED_CONDITIONS, t)
  );

  return (
    <div className={`space-y-4 ${className}`}>
      <section
        className="rounded-lg border border-red-100 bg-red-50/40 p-4 dark:border-red-900/40 dark:bg-red-950/20"
        aria-labelledby="patient-allergies-heading"
      >
        <h4
          id="patient-allergies-heading"
          className="text-xs font-semibold uppercase tracking-wide text-red-800 dark:text-red-300 mb-2.5"
        >
          {t("patients.allergies", "Allergies")}
        </h4>
        {allergies.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {localizedAllergies.map((allergy) => (
              <span
                key={allergy}
                className="inline-flex items-center px-2.5 py-1 text-xs font-medium rounded-md bg-white/80 dark:bg-red-950/40 text-red-800 dark:text-red-200 border border-red-200/80 dark:border-red-900/50"
              >
                {allergy}
              </span>
            ))}
          </div>
        ) : (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t("patients.noAllergies", "No allergies recorded")}
          </p>
        )}
      </section>

      {(conditions.length > 0 || otherCondition) && (
        <section
          className="rounded-lg border border-amber-100 bg-amber-50/40 p-4 dark:border-amber-900/40 dark:bg-amber-950/20"
          aria-labelledby="patient-conditions-heading"
        >
          <h4
            id="patient-conditions-heading"
            className="text-xs font-semibold uppercase tracking-wide text-amber-900 dark:text-amber-300 mb-2.5"
          >
            {t("patients.chronicConditions", "Chronic Conditions")}
          </h4>
          <div className="flex flex-wrap gap-2">
            {localizedConditions.map((cond) => (
              <span
                key={cond}
                className="inline-flex items-center px-2.5 py-1 text-xs font-medium rounded-md bg-white/80 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-200/80 dark:border-amber-900/50"
              >
                {cond}
              </span>
            ))}
            {otherCondition &&
              otherCondition.split(/[\n,]+/).map((part) => {
                const trimmed = part.trim();
                if (!trimmed) return null;
                return (
                  <span
                    key={trimmed}
                    className="inline-flex items-center px-2.5 py-1 text-xs font-medium rounded-md bg-white/80 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-200/80 dark:border-amber-900/50"
                  >
                    {trimmed}
                  </span>
                );
              })}
          </div>
        </section>
      )}
    </div>
  );
}
