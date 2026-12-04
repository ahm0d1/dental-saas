"use client";

import React from "react";
import Link from "next/link";
import { useLocale } from "@/context/LocaleContext";

interface ErrorStateProps {
  title?: string;
  message?: string;
  statusCode?: number;
  onRetry?: () => void;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title,
  message,
  statusCode,
  onRetry,
}) => {
  const { t } = useLocale();

  const is401 = statusCode === 401;
  const is403 = statusCode === 403;
  const is422 = statusCode === 422;

  // Compute title based on status code if not explicitly provided
  const displayTitle =
    title ||
    (is403
      ? t("common.forbiddenTitle", "Access Denied")
      : is401
      ? t("common.unauthorizedTitle", "Session Expired")
      : is422
      ? t("common.validationTitle", "Request Error")
      : t("common.errorTitle", "Something went wrong"));

  // Compute message based on status code if not provided
  const displayMessage =
    message ||
    (is403
      ? t(
          "common.forbiddenMessage",
          "You do not have permission to view or manage this resource. Please contact your clinic administrator."
        )
      : is401
      ? t("common.unauthorizedMessage", "Your session has expired. Please sign in again.")
      : is422
      ? t("common.validationMessage", "The request could not be processed due to validation or business rules.")
      : t("common.errorMessage", "Failed to load data from server. Please try again."));

  // Icon selection
  const icon = is403 ? "🔒" : is401 ? "🔑" : is422 ? "📋" : "⚠️";

  return (
    <div
      role="alert"
      className={`flex flex-col items-center justify-center p-8 md:p-12 text-center rounded-xl border my-4 ${
        is403
          ? "border-amber-200 bg-amber-50/40 dark:border-amber-900/40 dark:bg-amber-950/20"
          : "border-rose-200 bg-rose-50/30 dark:border-rose-900/40 dark:bg-rose-950/20"
      }`}
    >
      <div
        className={`flex items-center justify-center w-12 h-12 mb-4 rounded-full text-2xl font-bold ${
          is403
            ? "bg-amber-100 text-amber-600 dark:bg-amber-900/40 dark:text-amber-400"
            : "bg-rose-100 text-rose-600 dark:bg-rose-900/40 dark:text-rose-400"
        }`}
      >
        {icon}
      </div>

      <h3
        className={`text-base font-semibold mb-1 ${
          is403 ? "text-amber-900 dark:text-amber-300" : "text-rose-900 dark:text-rose-300"
        }`}
      >
        {displayTitle} {statusCode ? `(${statusCode})` : ""}
      </h3>

      <p className="text-sm text-gray-600 dark:text-gray-400 max-w-md mb-5">
        {displayMessage}
      </p>

      <div className="flex items-center gap-3">
        {onRetry && !is401 && !is403 && (
          <button
            onClick={onRetry}
            type="button"
            className="px-4 py-2 text-sm font-medium text-white bg-rose-600 rounded-lg hover:bg-rose-700 shadow-xs transition-colors"
          >
            {t("common.retry", "Retry")}
          </button>
        )}

        {is403 && (
          <Link
            href="/"
            className="px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 shadow-xs transition-colors"
          >
            {t("common.backToDashboard", "Back to Dashboard")}
          </Link>
        )}

        {is401 && (
          <Link
            href="/signin"
            className="px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 shadow-xs transition-colors"
          >
            {t("common.backToSignIn", "Back to Sign In")}
          </Link>
        )}
      </div>
    </div>
  );
};
