"use client";

import Image from "next/image";
import Link from "next/link";
import React from "react";
import { useLocale } from "@/context/LocaleContext";

type Translate = (key: string, fallback?: string) => string;

interface ErrorScreenProps {
  /** From a Next.js error boundary. Only the digest is shown, as a reference for support. */
  error?: Error & { digest?: string };
  onRetry?: () => void;
  homeHref?: string;
  /** Full page (no app layout around it) or inside the layout, next to the sidebar. */
  fullScreen?: boolean;
  /** For global-error, which renders outside the locale provider. */
  t?: Translate;
}

/** Same look as the 404 page, with "Try again" for errors a retry can fix. */
export function ErrorScreen({ error, onRetry, homeHref = "/", fullScreen = false, t: tOverride }: ErrorScreenProps) {
  const { t: tContext } = useLocale();
  const t = tOverride ?? tContext;

  return (
    <div
      className={`relative z-1 flex flex-col items-center justify-center overflow-hidden p-6 ${
        fullScreen ? "min-h-screen" : "min-h-[60vh]"
      }`}
    >
      <div className="mx-auto w-full max-w-[242px] text-center sm:max-w-[472px]">
        <h1 className="mb-8 font-bold text-gray-800 text-title-md dark:text-white/90 xl:text-title-2xl">
          {t("errorPages.error", "ERROR")}
        </h1>

        <Image src="/images/error/500.svg" alt="500" className="mx-auto dark:hidden" width={472} height={131} />
        <Image src="/images/error/500-dark.svg" alt="500" className="mx-auto hidden dark:block" width={472} height={131} />

        <p className="mt-10 mb-6 text-base text-gray-700 dark:text-gray-400 sm:text-lg">
          {t("errorPages.errorMessage", "Something went wrong on our side. Please try again.")}
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3">
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center justify-center rounded-lg bg-brand-500 px-5 py-3.5 text-sm font-medium text-white shadow-theme-xs hover:bg-brand-600 active:bg-brand-700"
            >
              {t("errorPages.tryAgain", "Try again")}
            </button>
          ) : null}
          <Link
            href={homeHref}
            className="inline-flex items-center justify-center rounded-lg border border-gray-300 bg-white px-5 py-3.5 text-sm font-medium text-gray-700 shadow-theme-xs hover:bg-gray-50 hover:text-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400 dark:hover:bg-white/[0.03] dark:hover:text-gray-200"
          >
            {t("errorPages.backToHome", "Back to Home Page")}
          </Link>
        </div>

        {error?.digest ? (
          <p className="mt-6 text-xs text-gray-400 dark:text-gray-500">
            {t("errorPages.errorCode", "Error code")}:{" "}
            <span dir="ltr" className="font-mono">
              {error.digest}
            </span>
          </p>
        ) : null}
      </div>
    </div>
  );
}
