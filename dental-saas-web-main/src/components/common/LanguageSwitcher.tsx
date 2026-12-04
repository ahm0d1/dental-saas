"use client";

import React from "react";
import { useLocale } from "@/context/LocaleContext";

const EgyptFlag = () => (
  <svg viewBox="0 0 24 24" className="h-full w-full" xmlns="http://www.w3.org/2000/svg">
    <rect width="24" height="8" fill="#CE1126" />
    <rect y="8" width="24" height="8" fill="#FFFFFF" />
    <rect y="16" width="24" height="8" fill="#000000" />
    <path d="M12 9.3l1.9 1.3-.5 3.1h-2.8l-.5-3.1z" fill="#C09300" />
  </svg>
);

const UsaFlag = () => (
  <svg viewBox="0 0 24 24" className="h-full w-full" xmlns="http://www.w3.org/2000/svg">
    <rect width="24" height="24" fill="#FFFFFF" />
    <rect y="0.000" width="24" height="1.846" fill="#B22234" />
    <rect y="3.692" width="24" height="1.846" fill="#B22234" />
    <rect y="7.385" width="24" height="1.846" fill="#B22234" />
    <rect y="11.077" width="24" height="1.846" fill="#B22234" />
    <rect y="14.769" width="24" height="1.846" fill="#B22234" />
    <rect y="18.462" width="24" height="1.846" fill="#B22234" />
    <rect y="22.154" width="24" height="1.846" fill="#B22234" />
    <rect width="11.5" height="12.923" fill="#3C3B6E" />
    <g fill="#FFFFFF">
      <circle cx="1.6" cy="1.7" r="0.55" /><circle cx="4.4" cy="1.7" r="0.55" /><circle cx="7.2" cy="1.7" r="0.55" /><circle cx="10.0" cy="1.7" r="0.55" /><circle cx="3.0" cy="4.7" r="0.55" /><circle cx="5.8" cy="4.7" r="0.55" /><circle cx="8.6" cy="4.7" r="0.55" /><circle cx="1.6" cy="7.7" r="0.55" /><circle cx="4.4" cy="7.7" r="0.55" /><circle cx="7.2" cy="7.7" r="0.55" /><circle cx="10.0" cy="7.7" r="0.55" /><circle cx="3.0" cy="10.7" r="0.55" /><circle cx="5.8" cy="10.7" r="0.55" /><circle cx="8.6" cy="10.7" r="0.55" />
    </g>
  </svg>
);

export const LanguageSwitcher: React.FC<{ className?: string }> = ({ className = "" }) => {
  const { locale, setLocale } = useLocale();

  const toggleLanguage = () => {
    setLocale(locale === "en" ? "ar" : "en");
  };

  return (
    <button
      onClick={toggleLanguage}
      type="button"
      className={`relative flex items-center justify-center text-gray-500 transition-colors bg-white border border-gray-200 rounded-full h-11 w-11 hover:bg-gray-100 hover:text-gray-700 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white ${className}`}
      title={locale === "en" ? "التبديل إلى العربية" : "Switch to English"}
      aria-label={locale === "en" ? "التبديل إلى العربية" : "Switch to English"}
    >
      <span className="block h-6 w-6 overflow-hidden rounded-full ring-1 ring-gray-200 dark:ring-gray-700" aria-hidden>
        {locale === "ar" ? <EgyptFlag /> : <UsaFlag />}
      </span>
    </button>
  );
};