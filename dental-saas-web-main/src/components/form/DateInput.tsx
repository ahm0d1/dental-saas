"use client";

import React, { useEffect, useRef } from "react";
import flatpickr from "flatpickr";
import { Arabic } from "flatpickr/dist/l10n/ar";
import monthSelectPlugin from "flatpickr/dist/plugins/monthSelect";
import "flatpickr/dist/flatpickr.css";
import "flatpickr/dist/plugins/monthSelect/style.css";
import { useLocale } from "@/hooks";
import { CLINIC_WEEK_START_JS_DAY } from "@/lib/dateUtils";

type DateInputProps = {
  /** YYYY-MM-DD (or YYYY-MM with mode="month"); "" when empty. */
  value: string;
  onChange: (value: string) => void;
  mode?: "date" | "month";
  /** Classes for the field itself, as on the <input type="date"> it replaces. */
  className?: string;
  wrapperClassName?: string;
  min?: string;
  max?: string;
  id?: string;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  title?: string;
  dir?: "ltr" | "rtl";
  "aria-label"?: string;
};

const PASS_THROUGH_KEYS = new Set(["Tab", "Escape", "Enter", "Shift"]);

/**
 * App-styled date (or month) field in place of the browser calendar: the same flatpickr
 * popup as the other date filters, Arabic month names, week starting Saturday.
 * Picking only: typing is blocked, Backspace/Delete clear the value.
 */
export function DateInput({
  value,
  onChange,
  mode = "date",
  className = "",
  wrapperClassName = "relative",
  min,
  max,
  id,
  required,
  disabled,
  placeholder,
  title,
  dir,
  "aria-label": ariaLabel,
}: DateInputProps) {
  const { locale } = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);
  const instanceRef = useRef<flatpickr.Instance | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const initial = useRef({ value, min, max });
  const format = mode === "month" ? "Y-m" : "Y-m-d";

  useEffect(() => {
    if (!inputRef.current) return;
    const instance = flatpickr(inputRef.current, {
      dateFormat: format,
      defaultDate: initial.current.value || undefined,
      minDate: initial.current.min || undefined,
      maxDate: initial.current.max || undefined,
      // allowInput keeps the field writable for the browser's `required` check; typing is blocked below.
      allowInput: true,
      disableMobile: true,
      locale:
        locale === "ar"
          ? { ...Arabic, firstDayOfWeek: CLINIC_WEEK_START_JS_DAY }
          : { firstDayOfWeek: CLINIC_WEEK_START_JS_DAY },
      plugins: mode === "month" ? [monthSelectPlugin({ shorthand: false, dateFormat: "Y-m" })] : [],
      onChange: (_dates, dateStr) => onChangeRef.current(dateStr),
    });
    instanceRef.current = instance;
    return () => {
      instance.destroy();
      instanceRef.current = null;
    };
  }, [format, locale, mode]);

  useEffect(() => {
    const instance = instanceRef.current;
    if (!instance) return;
    const selected = instance.selectedDates[0];
    const current = selected ? instance.formatDate(selected, format) : "";
    if (current === value) return;
    if (value) instance.setDate(value, false);
    else instance.clear(false);
  }, [format, value]);

  useEffect(() => {
    instanceRef.current?.set("minDate", min || undefined);
  }, [min]);

  useEffect(() => {
    instanceRef.current?.set("maxDate", max || undefined);
  }, [max]);

  return (
    <div className={wrapperClassName} dir={dir}>
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="none"
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Backspace" || event.key === "Delete") {
            event.preventDefault();
            if (value) onChange("");
            return;
          }
          if (!PASS_THROUGH_KEYS.has(event.key) && !event.key.startsWith("Arrow")) event.preventDefault();
        }}
        onPaste={(event) => event.preventDefault()}
        required={required}
        disabled={disabled}
        placeholder={placeholder}
        title={title}
        aria-label={ariaLabel}
        className={`${className} cursor-pointer pe-9 disabled:cursor-not-allowed`}
      />
      <span className="pointer-events-none absolute inset-y-0 end-2.5 flex items-center text-gray-400 dark:text-gray-500">
        {/* Same drawing as CalenderIcon, inline so tests that mock "@/icons" still render this field. */}
        <svg className="size-5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path fillRule="evenodd" clipRule="evenodd" d="M8 2C8.41421 2 8.75 2.33579 8.75 2.75V3.75H15.25V2.75C15.25 2.33579 15.5858 2 16 2C16.4142 2 16.75 2.33579 16.75 2.75V3.75H18.5C19.7426 3.75 20.75 4.75736 20.75 6V9V19C20.75 20.2426 19.7426 21.25 18.5 21.25H5.5C4.25736 21.25 3.25 20.2426 3.25 19V9V6C3.25 4.75736 4.25736 3.75 5.5 3.75H7.25V2.75C7.25 2.33579 7.58579 2 8 2ZM8 5.25H5.5C5.08579 5.25 4.75 5.58579 4.75 6V8.25H19.25V6C19.25 5.58579 18.9142 5.25 18.5 5.25H16H8ZM19.25 9.75H4.75V19C4.75 19.4142 5.08579 19.75 5.5 19.75H18.5C18.9142 19.75 19.25 19.4142 19.25 19V9.75Z" fill="currentColor" />
        </svg>
      </span>
    </div>
  );
}
