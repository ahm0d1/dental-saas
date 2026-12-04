"use client";

import React from "react";

interface FormFieldProps {
  label?: string;
  required?: boolean;
  error?: string | string[];
  hint?: string;
  /** Optional element rendered at the end of the label row (e.g. a small link). */
  labelAction?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

/**
 * Standard form field wrapper for inputs/selects with label, required asterisk, and field-level error messages.
 */
export const FormField: React.FC<FormFieldProps> = ({
  label,
  required = false,
  error,
  hint,
  labelAction,
  children,
  className = "",
}) => {
  const errorMessage = Array.isArray(error) ? error[0] : error;

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      {label && !labelAction && (
        <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
          {label}
          {required && <span className="text-rose-500 ms-1">*</span>}
        </label>
      )}
      {label && labelAction && (
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-semibold text-gray-700 dark:text-gray-300">
            {label}
            {required && <span className="text-rose-500 ms-1">*</span>}
          </label>
          {labelAction}
        </div>
      )}
      {children}
      {hint && !errorMessage && (
        <p className="text-xs text-gray-500 dark:text-gray-400">{hint}</p>
      )}
      {errorMessage && (
        <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{errorMessage}</p>
      )}
    </div>
  );
};
