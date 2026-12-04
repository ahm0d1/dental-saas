"use client";

import React from "react";

interface FormErrorAlertProps {
  message?: string | null;
  errors?: Record<string, string[]> | null;
  /** Maps API field keys (e.g. full_name) to localized labels for error summaries. */
  fieldLabels?: Record<string, string>;
  /** Field keys whose messages render without a "label:" prefix. */
  hideFieldKeys?: string[];
}

/**
 * Top alert box for forms to surface general business-rule errors or validation summaries (422).
 */
export const FormErrorAlert: React.FC<FormErrorAlertProps> = ({ message, errors, fieldLabels, hideFieldKeys }) => {
  if (!message && (!errors || Object.keys(errors).length === 0)) return null;

  return (
    <div className="p-4 mb-4 rounded-lg border border-rose-200 bg-rose-50 dark:border-rose-900/50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300 text-sm">
      {message && <div className="font-semibold mb-1">{message}</div>}
      {errors && Object.keys(errors).length > 0 && (
        <ul className="list-disc list-inside space-y-0.5 text-xs text-rose-700 dark:text-rose-400">
          {Object.entries(errors).flatMap(([field, fieldErrors]) =>
            fieldErrors.map((err, i) => (
              <li key={`${field}-${i}`}>
                {hideFieldKeys?.includes(field) ? (
                  err
                ) : (
                  <>
                    <span className="font-medium">
                      {fieldLabels?.[field] ?? field.replace(/_/g, " ")}
                    </span>
                    : {err}
                  </>
                )}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
};
