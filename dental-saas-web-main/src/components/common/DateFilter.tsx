"use client";

import React, { useEffect, useRef } from "react";
import flatpickr from "flatpickr";
import { Arabic } from "flatpickr/dist/l10n/ar";
import "flatpickr/dist/flatpickr.css";
import { CalenderIcon } from "@/icons";
import { CLINIC_WEEK_START_JS_DAY } from "@/lib/dateUtils";
import { useLocale } from "@/hooks";

interface DateFilterProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** stacked: label above the field. inline: label beside the field. */
  layout?: "stacked" | "inline";
  showLabel?: boolean;
  inputClassName?: string;
}

const defaultInputClass =
  "h-9 w-full cursor-pointer rounded-lg border border-gray-200 bg-gray-50 px-3 pe-8 text-xs text-gray-900 focus:outline-hidden dark:border-gray-700 dark:bg-gray-800 dark:text-white";

export const DateFilter: React.FC<DateFilterProps> = ({
  id,
  label,
  value,
  onChange,
  layout = "stacked",
  showLabel = true,
  inputClassName = defaultInputClass,
}) => {
  const { locale } = useLocale();
  const onChangeRef = useRef(onChange);
  const valueRef = useRef(value);
  onChangeRef.current = onChange;
  valueRef.current = value;

  useEffect(() => {
    const instance = flatpickr(`#${id}`, {
      dateFormat: "Y-m-d",
      defaultDate: valueRef.current || undefined,
      allowInput: false,
      disableMobile: true,
      locale:
        locale === "ar"
          ? { ...Arabic, firstDayOfWeek: CLINIC_WEEK_START_JS_DAY }
          : { firstDayOfWeek: CLINIC_WEEK_START_JS_DAY },
      onChange: (_dates, dateStr) => onChangeRef.current(dateStr),
    });

    return () => {
      if (!Array.isArray(instance)) instance.destroy();
    };
  }, [id, locale]);

  useEffect(() => {
    const input = document.getElementById(id) as (HTMLInputElement & { _flatpickr?: flatpickr.Instance }) | null;
    const instance = input?._flatpickr;
    if (!instance) return;
    if ((value || "") !== instance.input.value) {
      instance.setDate(value || "", false);
    }
  }, [id, value]);

  const field = (
    <div className={`relative ${layout === "inline" ? "min-w-[148px]" : ""}`}>
      <input
        id={id}
        readOnly
        placeholder={label}
        aria-label={label}
        className={inputClassName}
      />
      <span className="pointer-events-none absolute inset-y-0 end-2 flex items-center text-gray-400">
        <CalenderIcon className="size-6" />
      </span>
    </div>
  );

  if (layout === "inline") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {showLabel ? (
          <label htmlFor={id} className="min-w-0 text-xs font-semibold text-gray-500 dark:text-gray-400">
            {label}:
          </label>
        ) : null}
        {field}
      </div>
    );
  }

  return (
    <div>
      {showLabel ? (
        <label htmlFor={id} className="mb-1 block text-xs font-semibold text-gray-500 dark:text-gray-400">
          {label}
        </label>
      ) : null}
      {field}
    </div>
  );
};
