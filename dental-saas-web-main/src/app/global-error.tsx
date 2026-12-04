"use client";

import "./globals.css";
import { useEffect, useState } from "react";
import { ErrorScreen } from "@/components/common/ErrorScreen";
import { ar } from "@/lib/i18n/dictionaries/ar";
import { en } from "@/lib/i18n/dictionaries/en";

type Locale = "ar" | "en";

// Same keys the root layout and providers use; they are not available here.
function readSettings(): { locale: Locale; dark: boolean } {
  try {
    const saved = localStorage.getItem("dental_app_locale");
    const locale: Locale =
      saved === "ar" || saved === "en" ? saved : navigator.language.slice(0, 2) === "ar" ? "ar" : "en";
    return { locale, dark: localStorage.getItem("theme") === "dark" };
  } catch {
    return { locale: "en", dark: false };
  }
}

/** Replaces the root layout when it fails, so there is no locale or theme provider here. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [settings, setSettings] = useState<{ locale: Locale; dark: boolean }>({ locale: "en", dark: false });

  useEffect(() => {
    console.error(error);
    setSettings(readSettings());
  }, [error]);

  const dict = settings.locale === "ar" ? ar : en;
  const t = (key: string, fallback?: string) => {
    let current: unknown = dict;
    for (const part of key.split(".")) {
      current = current && typeof current === "object" ? (current as Record<string, unknown>)[part] : undefined;
    }
    return typeof current === "string" ? current : fallback ?? key;
  };

  return (
    <html lang={settings.locale} dir={settings.locale === "ar" ? "rtl" : "ltr"} className={settings.dark ? "dark" : ""}>
      <body className="bg-white dark:bg-gray-900">
        <ErrorScreen error={error} onRetry={reset} fullScreen t={t} />
      </body>
    </html>
  );
}
