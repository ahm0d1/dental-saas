"use client";

import React, { useState } from "react";
import { useLocale } from "@/hooks";

const PRESET_MINUTES = [15, 30, 60];

interface DurationChipsProps {
  value: number;
  onChange: (minutes: number) => void;
  /** Upper bound for the "Other" input (default 480). */
  max?: number;
}

/**
 * Preset duration chips; "Other" reveals the number input. Shown automatically when the
 * current value (e.g. from the selected service) is not one of the presets.
 */
export function DurationChips({ value, onChange, max = 480 }: DurationChipsProps) {
  const { t } = useLocale();
  const [otherOpen, setOtherOpen] = useState(false);
  const isPreset = PRESET_MINUTES.includes(value);
  const showInput = otherOpen || !isPreset;

  const chipClass = (active: boolean) =>
    `h-8 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
      active
        ? "border-brand-500 bg-brand-500 text-white"
        : "border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
    }`;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {PRESET_MINUTES.map((mins) => (
        <button
          key={mins}
          type="button"
          onClick={() => {
            setOtherOpen(false);
            onChange(mins);
          }}
          className={chipClass(!showInput && value === mins)}
        >
          {mins} {t("common.mins", "mins")}
        </button>
      ))}
      <button type="button" onClick={() => setOtherOpen(true)} className={chipClass(showInput)}>
        {t("appointments.durationOther", "Other")}
      </button>
      {showInput && (
        <input
          type="number"
          required
          min={5}
          max={max}
          step={5}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-label={t("appointments.durationMinutes", "Duration (Minutes)")}
          className="h-8 w-20 rounded-lg border border-gray-200 bg-gray-50 px-2 text-sm text-gray-800 focus:border-brand-500 focus:outline-hidden dark:border-gray-700 dark:bg-gray-900 dark:text-white"
        />
      )}
    </div>
  );
}
