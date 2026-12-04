"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import flatpickr from "flatpickr";
import { Arabic } from "flatpickr/dist/l10n/ar";
import "flatpickr/dist/flatpickr.css";
import { FormField } from "@/components/common/FormField";
import { useLocale } from "@/hooks";
import { CalenderIcon } from "@/icons";
import { CLINIC_WEEK_START_JS_DAY } from "@/lib/dateUtils";
import {
  ageToDob,
  birthYearFromIso,
  dobToAge,
  parseIsoDob,
  validateAgeInputs,
  validateBirthDateIso,
  type BirthDateFieldError,
} from "../utils/birthDateUtils";

type BirthDateMode = "age" | "dob";

const inputClassName =
  "w-full h-11 px-3 py-2 text-sm rounded-[10px] border border-gray-200 bg-gray-50 dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:bg-white dark:focus:bg-gray-900 focus:outline-hidden";

const ltrInputClassName = `${inputClassName} text-start`;

interface BirthDateFieldProps {
  label: string;
  required?: boolean;
  error?: string | string[];
  value: string;
  onChange: (value: string) => void;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

function errorMessageKey(code: BirthDateFieldError): { key: string; fallback: string } {
  switch (code) {
    case "yearsRange":
      return { key: "patients.birthDateYearsRange", fallback: "Age must be between 0 and 120 years." };
    case "monthsRange":
      return { key: "patients.birthDateMonthsRange", fallback: "Months must be between 0 and 11." };
    case "invalidDate":
      return { key: "patients.birthDateInvalid", fallback: "Enter a valid calendar date." };
    case "futureDate":
      return { key: "patients.birthDateFuture", fallback: "Date of birth cannot be in the future." };
  }
}

export const BirthDateField: React.FC<BirthDateFieldProps> = ({
  label,
  required = false,
  error: serverError,
  value,
  onChange,
  inputRef,
}) => {
  const { t, locale } = useLocale();
  const fieldId = useId();
  const dobPickerId = `${fieldId}-dob-picker`;
  const helperId = `${fieldId}-helper`;
  const clientErrorId = `${fieldId}-client-error`;
  const warningId = `${fieldId}-warning`;
  const dobPlaceholder = t("patients.dobPickerPlaceholder", "Select date of birth");

  const [mode, setMode] = useState<BirthDateMode>("age");
  const [ageYears, setAgeYears] = useState("");
  const [ageMonths, setAgeMonths] = useState("");
  const [showMonths, setShowMonths] = useState(false);
  const [clientError, setClientError] = useState<BirthDateFieldError | null>(null);
  const [warning, setWarning] = useState(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    if (value) {
      const { years, months } = dobToAge(value);
      setAgeYears(String(years));
      setAgeMonths(months ? String(months) : "");
      setShowMonths(years < 3 || months > 0);
    } else {
      setAgeYears("");
      setAgeMonths("");
      setShowMonths(false);
    }
  }, [value]);

  useEffect(() => {
    if (mode !== "dob") return;

    const el = document.getElementById(dobPickerId);
    if (!el) return;

    const instance = flatpickr(el, {
      dateFormat: "Y-m-d",
      defaultDate: valueRef.current || undefined,
      maxDate: new Date(),
      allowInput: false,
      disableMobile: true,
      locale:
        locale === "ar"
          ? { ...Arabic, firstDayOfWeek: CLINIC_WEEK_START_JS_DAY }
          : { firstDayOfWeek: CLINIC_WEEK_START_JS_DAY },
      onChange: (_dates, dateStr) => {
        if (!dateStr) {
          setClientError(null);
          setWarning(false);
          onChangeRef.current("");
          return;
        }
        const result = validateBirthDateIso(dateStr);
        setClientError(result.error ?? null);
        setWarning(!!result.warningAgeOver100);
        if (!result.error) onChangeRef.current(dateStr);
      },
    });

    return () => {
      if (!Array.isArray(instance)) instance.destroy();
    };
  }, [dobPickerId, locale, mode]);

  useEffect(() => {
    if (mode !== "dob") return;
    const input = document.getElementById(dobPickerId) as
      | (HTMLInputElement & { _flatpickr?: flatpickr.Instance })
      | null;
    const instance = input?._flatpickr;
    if (!instance) return;
    if ((value || "") !== instance.input.value) {
      instance.setDate(value || "", false);
    }
  }, [dobPickerId, mode, value]);

  const applyAge = (yearsStr: string, monthsStr: string) => {
    const result = validateAgeInputs(yearsStr, monthsStr);
    setClientError(result.error ?? null);
    setWarning(!!result.warningAgeOver100);
    if (result.error) return;
    if (yearsStr === "" && monthsStr === "") {
      onChange("");
      return;
    }
    const years = yearsStr === "" ? 0 : Number(yearsStr);
    const months = monthsStr === "" ? 0 : Number(monthsStr);
    onChange(ageToDob(years, months));
  };

  const switchMode = (next: BirthDateMode) => {
    if (next === mode) return;
    if (next === "age" && value) {
      const { years, months } = dobToAge(value);
      setAgeYears(String(years));
      setAgeMonths(months ? String(months) : "");
      setShowMonths(years < 3 || months > 0);
      const v = validateAgeInputs(String(years), months ? String(months) : "");
      setClientError(v.error ?? null);
      setWarning(!!v.warningAgeOver100);
    }
    if (next === "dob" && value) {
      const parts = parseIsoDob(value);
      if (parts) {
        const v = validateBirthDateIso(value);
        setClientError(v.error ?? null);
        setWarning(!!v.warningAgeOver100);
      }
    }
    setMode(next);
  };

  const yearsNum = ageYears === "" ? null : Number(ageYears);
  const monthsVisible = showMonths || (yearsNum !== null && yearsNum < 3);

  const helperLine = (() => {
    if (!value || clientError) return null;
    if (mode === "age") {
      const year = birthYearFromIso(value);
      if (year === null) return null;
      return t("patients.approxBornYear", "Approx. born {year}").replace("{year}", String(year));
    }
    const { years, months } = dobToAge(value);
    if (years < 2) {
      return t("patients.ageHelperMonths", "Age: {months} months").replace("{months}", String(months + years * 12));
    }
    return t("patients.ageHelperYears", "Age: {years} years").replace("{years}", String(years));
  })();

  const serverErrorMessage = Array.isArray(serverError) ? serverError[0] : serverError;
  const clientErrorMessage = clientError
    ? t(errorMessageKey(clientError).key, errorMessageKey(clientError).fallback)
    : null;
  const displayError = serverErrorMessage || clientErrorMessage;

  const describedBy = [helperLine ? helperId : null, displayError ? clientErrorId : null, warning ? warningId : null]
    .filter(Boolean)
    .join(" ");

  return (
    <FormField
      label={label}
      required={required}
      error={displayError && !serverErrorMessage ? undefined : serverError}
      labelAction={
        <button
          type="button"
          onClick={() => switchMode(mode === "age" ? "dob" : "age")}
          className="text-xs font-medium text-brand-600 dark:text-brand-400 hover:underline"
        >
          {mode === "age"
            ? t("patients.knowDobLink", "Know the date of birth?")
            : t("patients.useAgeLink", "Use age instead")}
        </button>
      }
    >
      <div className="space-y-2">
        {mode === "age" ? (
          <div className="flex items-end gap-2">
            <div className="flex-1 min-w-[6rem]">
              <input
                ref={inputRef}
                id={fieldId}
                type="number"
                min={0}
                max={120}
                inputMode="numeric"
                aria-describedby={describedBy || undefined}
                value={ageYears}
                onChange={(e) => {
                  const next = e.target.value;
                  setAgeYears(next);
                  if (next !== "" && Number(next) < 3) setShowMonths(true);
                  applyAge(next, ageMonths);
                }}
                placeholder={t("patients.yearsPlaceholder", "Years")}
                className={ltrInputClassName}
              />
            </div>
            {monthsVisible && (
              <div className="w-24">
                <input
                  type="number"
                  min={0}
                  max={11}
                  inputMode="numeric"
                  value={ageMonths}
                  onChange={(e) => {
                    setAgeMonths(e.target.value);
                    applyAge(ageYears, e.target.value);
                  }}
                  placeholder={t("patients.monthsPlaceholder", "Months")}
                  className={ltrInputClassName}
                  aria-label={t("patients.months", "Months")}
                />
              </div>
            )}
            {!monthsVisible && (
              <button
                type="button"
                onClick={() => setShowMonths(true)}
                className="h-11 shrink-0 rounded-[10px] border border-dashed border-gray-300 px-3 text-xs font-medium text-brand-600 hover:bg-brand-50 dark:border-gray-700 dark:text-brand-400 dark:hover:bg-brand-500/10 transition-colors"
              >
                {t("patients.addMonthsLink", "+ months")}
              </button>
            )}
          </div>
        ) : (
          <div className="relative" aria-describedby={describedBy || undefined}>
            <input
              ref={inputRef}
              id={dobPickerId}
              readOnly
              placeholder={dobPlaceholder}
              aria-label={dobPlaceholder}
              className={`${inputClassName} cursor-pointer pe-10`}
            />
            <span className="pointer-events-none absolute inset-y-0 end-2 flex items-center text-gray-400 dark:text-gray-500">
              <CalenderIcon className="size-6" />
            </span>
          </div>
        )}

        {helperLine && (
          <p id={helperId} className="text-xs text-gray-500 dark:text-gray-400">
            {helperLine}
          </p>
        )}
        {clientErrorMessage && !serverErrorMessage && (
          <p id={clientErrorId} className="text-xs font-medium text-rose-600 dark:text-rose-400" role="alert">
            {clientErrorMessage}
          </p>
        )}
        {warning && !displayError && (
          <p id={warningId} className="text-xs text-amber-700 dark:text-amber-400" role="status">
            {t("patients.birthDateAgeWarning", "Patient age is over 100 years.")}
          </p>
        )}
      </div>
    </FormField>
  );
};

/** Returns true when birth date client validation passes (optional empty is valid). */
export function isBirthDateValidForSubmit(value: string): boolean {
  if (!value.trim()) return true;
  return !validateBirthDateIso(value).error;
}
