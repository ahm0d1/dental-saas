"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { setApiLocale } from "@/lib/api";
import { ar } from "@/lib/i18n/dictionaries/ar";
import { en } from "@/lib/i18n/dictionaries/en";
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatNumber,
  formatTime,
  Locale,
} from "@/lib/i18n/formatters";

interface LocaleContextType {
  locale: Locale;
  dir: "ltr" | "rtl";
  isRTL: boolean;
  setLocale: (locale: Locale) => void;
  t: (path: string, fallback?: string) => string;
  formatCurrency: (
    amount: number | string | null | undefined,
    currency?: string,
    options?: { maximumFractionDigits?: number; minimumFractionDigits?: number }
  ) => string;
  formatDate: (
    date: string | Date | null | undefined,
    options?: Intl.DateTimeFormatOptions
  ) => string;
  formatDateTime: (
    date: string | Date | null | undefined,
    options?: Intl.DateTimeFormatOptions
  ) => string;
  formatTime: (
    date: string | Date | null | undefined,
    options?: Intl.DateTimeFormatOptions
  ) => string;
  formatNumber: (value: number | string | null | undefined) => string;
}

const LocaleContext = createContext<LocaleContextType | undefined>(undefined);

const dictionaries = { en, ar };
const LOCALE_STORAGE_KEY = "dental_app_locale";

export const LocaleProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [locale, setLocaleState] = useState<Locale>("en");

  const applyLocale = useCallback((newLocale: Locale) => {
    setLocaleState(newLocale);
    setApiLocale(newLocale);
    if (typeof window !== "undefined") {
      const dir = newLocale === "ar" ? "rtl" : "ltr";
      document.documentElement.dir = dir;
      document.documentElement.lang = newLocale;
      localStorage.setItem(LOCALE_STORAGE_KEY, newLocale);
    }
  }, []);

  const setLocale = (newLocale: Locale) => {
    applyLocale(newLocale);
  };

  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedLocale = localStorage.getItem(LOCALE_STORAGE_KEY) as Locale | null;
      if (savedLocale && (savedLocale === "en" || savedLocale === "ar")) {
        applyLocale(savedLocale);
      } else {
        const browserLang = navigator.language.slice(0, 2);
        const initialLocale: Locale = browserLang === "ar" ? "ar" : "en";
        applyLocale(initialLocale);
      }
    }
  }, [applyLocale]);

  // Nested translation helper: t("nav.dashboard") or t("enums.role.owner")
  const t = useCallback(
    (path: string, fallback?: string): string => {
      const dict = dictionaries[locale] || dictionaries.en;
      const keys = path.split(".");
      let current: unknown = dict;

      for (const key of keys) {
        if (current && typeof current === "object" && key in (current as Record<string, unknown>)) {
          current = (current as Record<string, unknown>)[key];
        } else {
          return fallback ?? path;
        }
      }

      return typeof current === "string" ? current : (fallback ?? path);
    },
    [locale]
  );

  const formatCurrencyBound = useCallback(
    (
      amount: number | string | null | undefined,
      currency?: string,
      options?: { maximumFractionDigits?: number; minimumFractionDigits?: number }
    ) => formatCurrency(amount, locale, currency, options),
    [locale]
  );

  const formatDateBound = useCallback(
    (date: string | Date | null | undefined, options?: Intl.DateTimeFormatOptions) =>
      formatDate(date, locale, options),
    [locale]
  );

  const formatDateTimeBound = useCallback(
    (date: string | Date | null | undefined, options?: Intl.DateTimeFormatOptions) =>
      formatDateTime(date, locale, options),
    [locale]
  );

  const formatTimeBound = useCallback(
    (date: string | Date | null | undefined, options?: Intl.DateTimeFormatOptions) =>
      formatTime(date, locale, options),
    [locale]
  );

  const formatNumberBound = useCallback(
    (value: number | string | null | undefined) => formatNumber(value, locale),
    [locale]
  );

  const dir = locale === "ar" ? "rtl" : "ltr";
  const isRTL = locale === "ar";

  return (
    <LocaleContext.Provider
      value={{
        locale,
        dir,
        isRTL,
        setLocale,
        t,
        formatCurrency: formatCurrencyBound,
        formatDate: formatDateBound,
        formatDateTime: formatDateTimeBound,
        formatTime: formatTimeBound,
        formatNumber: formatNumberBound,
      }}
    >
      {children}
    </LocaleContext.Provider>
  );
};

const defaultLocaleContext: LocaleContextType = {
  locale: "en",
  dir: "ltr",
  isRTL: false,
  setLocale: () => {},
  t: (key: string, fallback?: string) => fallback || key,
  formatCurrency: (amount) => String(amount ?? ""),
  formatDate: (date) => (date ? String(date) : ""),
  formatDateTime: (date) => (date ? String(date) : ""),
  formatTime: (date) => (date ? String(date) : ""),
  formatNumber: (val) => String(val ?? ""),
};

export const useLocale = (): LocaleContextType => {
  const context = useContext(LocaleContext);
  return context || defaultLocaleContext;
};
