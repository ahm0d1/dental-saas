"use client";

import React, { useMemo } from "react";
import { useLocale } from "@/hooks";
import { formatTimeAmPm } from "@/lib/dateUtils";
import { SelectMenu } from "@/components/form/SelectMenu";

type TimeSelectProps = {
  /** HH:mm (24-hour), or "" when empty. */
  value: string;
  onChange: (value: string) => void;
  /** Minutes between options. A saved value off this grid is still listed. */
  stepMinutes?: number;
  className?: string;
  id?: string;
  required?: boolean;
  disabled?: boolean;
  "aria-label"?: string;
};

/**
 * Time picker in place of <input type="time">: a styled select of times every
 * `stepMinutes`, shown as 12-hour (09:00 ص / 09:00 AM) like the appointment slots.
 */
export function TimeSelect({
  value,
  onChange,
  stepMinutes = 15,
  className = "",
  id,
  required,
  disabled,
  "aria-label": ariaLabel,
}: TimeSelectProps) {
  const { locale } = useLocale();
  const isArabic = locale === "ar";

  const options = useMemo(() => {
    const times: string[] = [];
    for (let minutes = 0; minutes < 24 * 60; minutes += stepMinutes) {
      times.push(`${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`);
    }
    const current = value.slice(0, 5);
    if (/^\d{2}:\d{2}$/.test(current) && !times.includes(current)) {
      times.push(current);
      times.sort();
    }
    return times;
  }, [stepMinutes, value]);

  return (
    <SelectMenu
      id={id}
      dir="ltr"
      value={value.slice(0, 5)}
      onChange={onChange}
      required={required}
      disabled={disabled}
      aria-label={ariaLabel}
      placeholder="--:--"
      className={className}
      options={options.map((time) => ({ value: time, label: formatTimeAmPm(time, isArabic) }))}
    />
  );
}
