"use client";

import React, { useState } from "react";
import { useLocale } from "@/hooks";

export interface PredefinedItem {
  id: string;
  labelKey: string;
  defaultLabel: string;
}

export const PREDEFINED_ALLERGIES: PredefinedItem[] = [
  { id: "penicillin", labelKey: "allergy_penicillin", defaultLabel: "Penicillin" },
  { id: "amoxicillin", labelKey: "allergy_amoxicillin", defaultLabel: "Amoxicillin" },
  { id: "latex", labelKey: "allergy_latex", defaultLabel: "Latex" },
  { id: "sulfa", labelKey: "allergy_sulfa", defaultLabel: "Sulfa Drugs" },
  { id: "aspirin", labelKey: "allergy_aspirin", defaultLabel: "Aspirin" },
  { id: "lidocaine", labelKey: "allergy_lidocaine", defaultLabel: "Local Anesthetics (Lidocaine)" },
  { id: "nsaids", labelKey: "allergy_nsaids", defaultLabel: "Ibuprofen / NSAIDs" },
  { id: "codeine", labelKey: "allergy_codeine", defaultLabel: "Codeine" },
];

export const PREDEFINED_CONDITIONS: PredefinedItem[] = [
  { id: "diabetes", labelKey: "condition_diabetes", defaultLabel: "Diabetes" },
  { id: "hypertension", labelKey: "condition_hypertension", defaultLabel: "Hypertension" },
  { id: "asthma", labelKey: "condition_asthma", defaultLabel: "Asthma" },
  { id: "heart_disease", labelKey: "condition_heart_disease", defaultLabel: "Heart Disease" },
  { id: "bleeding_disorders", labelKey: "condition_bleeding_disorders", defaultLabel: "Bleeding Disorders" },
  { id: "hepatitis", labelKey: "condition_hepatitis", defaultLabel: "Hepatitis" },
  { id: "kidney_disease", labelKey: "condition_kidney_disease", defaultLabel: "Kidney Disease" },
  { id: "epilepsy", labelKey: "condition_epilepsy", defaultLabel: "Epilepsy" },
];

export const HIGH_RISK_CONDITION_IDS = new Set([
  "diabetes",
  "heart_disease",
  "hypertension",
  "bleeding_disorders",
]);

export interface MedicalHistoryData {
  allergies: string[];
  chronic_conditions: string[];
  [key: string]: unknown;
}

export interface ParsedMedicalHistory {
  allergies: string[];
  selectedConditions: string[];
  hasOtherCondition: boolean;
  otherConditionText: string;
}

function normalizeText(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function localizeStoredItem(
  value: string,
  predefined: PredefinedItem[],
  t: (key: string, fallback: string) => string
): string {
  const normalized = normalizeText(value);
  const match = predefined.find(
    (item) =>
      normalizeText(item.defaultLabel) === normalized || normalizeText(item.id) === normalized
  );
  return match ? t(`patients.${match.labelKey}`, match.defaultLabel) : value;
}

export function parseMedicalHistory(raw: unknown): ParsedMedicalHistory {
  const result: ParsedMedicalHistory = {
    allergies: [],
    selectedConditions: [],
    hasOtherCondition: false,
    otherConditionText: "",
  };

  if (!raw) return result;

  let obj: Record<string, unknown> = {};

  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      if (raw.trim()) {
        result.hasOtherCondition = true;
        result.otherConditionText = raw.trim();
      }
      return result;
    }
  } else if (typeof raw === "object" && raw !== null) {
    obj = raw as Record<string, unknown>;
  }

  if (Array.isArray(obj.allergies)) {
    const set = new Set<string>();
    for (const item of obj.allergies) {
      if (typeof item === "string" && item.trim()) {
        set.add(item.trim());
      }
    }
    result.allergies = Array.from(set);
  }

  const conditionsFromPayload: string[] = [];

  if (Array.isArray(obj.chronic_conditions)) {
    for (const item of obj.chronic_conditions) {
      if (typeof item === "string" && item.trim()) {
        conditionsFromPayload.push(item.trim());
      }
    }
  }

  for (const cond of PREDEFINED_CONDITIONS) {
    if (obj[cond.id] === true || obj[cond.defaultLabel.toLowerCase()] === true) {
      if (!conditionsFromPayload.includes(cond.defaultLabel)) {
        conditionsFromPayload.push(cond.defaultLabel);
      }
    }
  }

  const predefinedMatched: string[] = [];
  const customConditions: string[] = [];

  for (const rawCondition of conditionsFromPayload) {
    const normalized = normalizeText(rawCondition);
    const matched = PREDEFINED_CONDITIONS.find(
      (p) => normalizeText(p.defaultLabel) === normalized || normalizeText(p.id) === normalized
    );

    if (matched) {
      if (!predefinedMatched.includes(matched.defaultLabel)) {
        predefinedMatched.push(matched.defaultLabel);
      }
    } else if (!customConditions.includes(rawCondition)) {
      customConditions.push(rawCondition);
    }
  }

  result.selectedConditions = predefinedMatched;

  if (customConditions.length > 0) {
    result.hasOtherCondition = true;
    result.otherConditionText = customConditions.join(", ");
  }

  return result;
}

export function serializeMedicalHistory(
  allergies: string[],
  selectedConditions: string[],
  hasOtherCondition: boolean,
  otherConditionText: string
): MedicalHistoryData {
  const finalAllergies: string[] = Array.from(
    new Set(allergies.map((a) => a.trim()).filter(Boolean))
  );

  const finalConditionsSet = new Set<string>();
  for (const cond of selectedConditions) {
    if (cond.trim()) {
      finalConditionsSet.add(cond.trim());
    }
  }

  if (hasOtherCondition && otherConditionText.trim()) {
    const customItems = otherConditionText
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    for (const item of customItems) {
      finalConditionsSet.add(item);
    }
  }

  return {
    allergies: finalAllergies,
    chronic_conditions: Array.from(finalConditionsSet),
  };
}

export function medicalHistoryBadgeCount(
  allergies: string[],
  selectedConditions: string[],
  hasOtherCondition: boolean,
  otherConditionText: string
): number {
  const conditionCount =
    selectedConditions.length + (hasOtherCondition && otherConditionText.trim() ? 1 : 0);
  return allergies.length + conditionCount;
}

export function medicalHistoryCollapsedSummary(
  allergies: string[],
  selectedConditions: string[],
  hasOtherCondition: boolean,
  otherConditionText: string,
  t: (key: string, fallback: string) => string
): string {
  const parts: string[] = [];
  if (allergies.length > 0) {
    parts.push(
      allergies
        .slice(0, 2)
        .map((a) => localizeStoredItem(a, PREDEFINED_ALLERGIES, t))
        .join(", ")
    );
  }
  const condLabels = selectedConditions
    .slice(0, 2)
    .map((c) => {
      const item = PREDEFINED_CONDITIONS.find((p) => p.defaultLabel === c);
      return item ? t(`patients.${item.labelKey}`, item.defaultLabel) : c;
    });
  if (condLabels.length) parts.push(condLabels.join(", "));
  if (hasOtherCondition && otherConditionText.trim()) {
    parts.push(otherConditionText.trim());
  }
  return (
    parts.join(" · ") ||
    t("patients.medicalHistoryNoneRecorded", "No allergies or conditions recorded")
  );
}

interface MedicalHistoryInputProps {
  allergies: string[];
  onChangeAllergies: (allergies: string[]) => void;
  selectedConditions: string[];
  onChangeSelectedConditions: (conditions: string[]) => void;
  hasOtherCondition: boolean;
  onChangeHasOtherCondition: (hasOther: boolean) => void;
  otherConditionText: string;
  onChangeOtherConditionText: (text: string) => void;
  error?: string | string[];
}

export const MedicalHistoryInput: React.FC<MedicalHistoryInputProps> = ({
  allergies,
  onChangeAllergies,
  selectedConditions,
  onChangeSelectedConditions,
  hasOtherCondition,
  onChangeHasOtherCondition,
  otherConditionText,
  onChangeOtherConditionText,
  error,
}) => {
  const { t } = useLocale();
  const [customAllergyInput, setCustomAllergyInput] = useState("");

  const handleTogglePredefinedAllergy = (label: string) => {
    if (allergies.some((a) => a.toLowerCase() === label.toLowerCase())) {
      onChangeAllergies(allergies.filter((a) => a.toLowerCase() !== label.toLowerCase()));
    } else {
      onChangeAllergies([...allergies, label]);
    }
  };

  const handleRemoveAllergy = (allergyToRemove: string) => {
    onChangeAllergies(allergies.filter((a) => a !== allergyToRemove));
  };

  const handleAddCustomAllergy = (e?: React.MouseEvent | React.KeyboardEvent) => {
    if (e) e.preventDefault();
    const trimmed = customAllergyInput.trim();
    if (!trimmed) return;
    if (!allergies.some((a) => a.toLowerCase() === trimmed.toLowerCase())) {
      onChangeAllergies([...allergies, trimmed]);
    }
    setCustomAllergyInput("");
  };

  const handleKeyDownCustomAllergy = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      handleAddCustomAllergy();
    }
  };

  const handleToggleCondition = (conditionLabel: string) => {
    if (selectedConditions.includes(conditionLabel)) {
      onChangeSelectedConditions(selectedConditions.filter((c) => c !== conditionLabel));
    } else {
      onChangeSelectedConditions([...selectedConditions, conditionLabel]);
    }
  };

  const errorMessage = Array.isArray(error) ? error.join(", ") : error;

  return (
    <div className="space-y-5">
      {errorMessage && (
        <div className="p-3 text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 rounded-lg">
          {errorMessage}
        </div>
      )}

      <div className="space-y-3">
        <div>
          <span className="text-sm font-semibold text-gray-800 dark:text-gray-100">
            {t("patients.allergies", "Allergies")}
          </span>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            {t("patients.allergiesSubtitle", "Select known allergies or add custom ones")}
          </p>
        </div>

        <div className="flex flex-wrap gap-2 min-h-[32px]">
          {allergies.map((allergy) => {
            const displayAllergy = localizeStoredItem(allergy, PREDEFINED_ALLERGIES, t);
            return (
              <span
                key={allergy}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900/50"
              >
                <span>{displayAllergy}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveAllergy(allergy)}
                  aria-label={`${t("common.remove", "Remove")} ${displayAllergy}`}
                  className="w-4 h-4 rounded-full inline-flex items-center justify-center text-red-500 hover:text-red-700"
                >
                  &times;
                </button>
              </span>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PREDEFINED_ALLERGIES.map((item) => {
            const localizedLabel = t(`patients.${item.labelKey}`, item.defaultLabel);
            const isSelected = allergies.some(
              (a) =>
                a.toLowerCase() === item.defaultLabel.toLowerCase() ||
                a.toLowerCase() === localizedLabel.toLowerCase()
            );
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTogglePredefinedAllergy(item.defaultLabel)}
                className={`px-2.5 py-1 text-xs rounded-full border transition-all ${
                  isSelected
                    ? "bg-red-500 text-white border-red-500 font-medium"
                    : "bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-red-300"
                }`}
              >
                {localizedLabel}
              </button>
            );
          })}
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={customAllergyInput}
            onChange={(e) => setCustomAllergyInput(e.target.value)}
            onKeyDown={handleKeyDownCustomAllergy}
            placeholder={t("patients.addAllergyPlaceholder", "Add other allergy (e.g. Sulfa, Pollen)...")}
            className="flex-1 h-9 px-3 text-xs rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-700 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
          />
          <button
            type="button"
            onClick={handleAddCustomAllergy}
            disabled={!customAllergyInput.trim()}
            className="px-3.5 h-9 text-xs font-medium rounded-lg bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 disabled:opacity-40"
          >
            {t("patients.addAllergyButton", "Add")}
          </button>
        </div>
      </div>

      <div className="border-t border-gray-200 dark:border-gray-800 pt-4 space-y-3">
        <div>
          <span className="text-sm font-semibold text-gray-800 dark:text-gray-100">
            {t("patients.chronicConditions", "Chronic Conditions")}
          </span>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            {t("patients.chronicConditionsSubtitle", "Select chronic conditions or specify others")}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PREDEFINED_CONDITIONS.map((cond) => {
            const isSelected = selectedConditions.includes(cond.defaultLabel);
            const localizedLabel = t(`patients.${cond.labelKey}`, cond.defaultLabel);
            const highRisk = HIGH_RISK_CONDITION_IDS.has(cond.id);
            return (
              <button
                key={cond.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleToggleCondition(cond.defaultLabel)}
                className={`px-2.5 py-1 text-xs rounded-full border transition-all ${
                  isSelected
                    ? "bg-brand-500 text-white border-brand-500 font-medium"
                    : highRisk
                      ? "bg-amber-50/80 dark:bg-amber-950/30 text-gray-800 dark:text-gray-200 border-amber-300 dark:border-amber-800"
                      : "bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:border-brand-300"
                }`}
              >
                {highRisk && (
                  <span className="sr-only">{t("patients.highRiskCondition", "High-risk condition")}: </span>
                )}
                {highRisk && !isSelected && (
                  <span className="me-1 text-amber-600 dark:text-amber-400" aria-hidden>
                    ●
                  </span>
                )}
                {localizedLabel}
              </button>
            );
          })}
          <button
            type="button"
            aria-pressed={hasOtherCondition}
            onClick={() => onChangeHasOtherCondition(!hasOtherCondition)}
            className={`px-2.5 py-1 text-xs rounded-full border transition-all ${
              hasOtherCondition
                ? "bg-brand-500 text-white border-brand-500 font-medium"
                : "bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700"
            }`}
          >
            {t("patients.otherCondition", "Other Condition")}
          </button>
        </div>

        {hasOtherCondition && (
          <input
            type="text"
            value={otherConditionText}
            onChange={(e) => onChangeOtherConditionText(e.target.value)}
            placeholder={t("patients.otherConditionPlaceholder", "Specify other condition(s)...")}
            className="w-full h-9 px-3 text-xs rounded-lg border border-brand-300 dark:border-brand-700 bg-white dark:bg-gray-900 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
          />
        )}
      </div>
    </div>
  );
};
