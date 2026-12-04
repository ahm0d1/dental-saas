"use client";

import React from "react";
import { useEnumLabels, useLocale } from "@/hooks";
import { APPOINTMENT_TYPES, AppointmentTypeValue } from "../constants/appointmentTypes";

interface AppointmentTypeSelectProps {
  value: AppointmentTypeValue;
  onChange: (value: AppointmentTypeValue) => void;
  required?: boolean;
  error?: string[];
}

export const AppointmentTypeSelect: React.FC<AppointmentTypeSelectProps> = ({
  value,
  onChange,
  required = true,
  error,
}) => {
  const { t } = useLocale();
  const { getOptions } = useEnumLabels();

  const options = getOptions("appointmentType", APPOINTMENT_TYPES);

  return (
    <div>
      <select
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value as AppointmentTypeValue)}
        className="w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
        aria-invalid={Boolean(error?.length)}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
        {t(
          "appointments.typeHint",
          "Consultations do not require a treatment. Link treatments only for treatment visits."
        )}
      </p>
    </div>
  );
};
