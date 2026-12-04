"use client";

import React from "react";
import { useLocale } from "@/context/LocaleContext";

type TableToolbarProps = {
  children: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
};

export function TableToolbar({ children, actions, className = "" }: TableToolbarProps) {
  return (
    <div
      className={`flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${className}`}
    >
      <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:gap-3 min-w-0">
        {children}
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}

type TableSearchProps = {
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
  placeholder?: string;
  className?: string;
  icon?: React.ReactNode;
  dir?: "auto" | "ltr" | "rtl";
  maxLength?: number;
};

export function TableSearch({
  value,
  onChange,
  onClear,
  placeholder = "Search…",
  className = "",
  icon,
  dir,
  maxLength,
}: TableSearchProps) {
  const { t } = useLocale();

  return (
    <div className={`relative w-full max-w-md ${className}`}>
      {icon ? (
        <span className="pointer-events-none absolute top-1/2 -translate-y-1/2 ltr:left-3 rtl:right-3 text-gray-400">
          {icon}
        </span>
      ) : null}
      <input
        type="search"
        dir={dir}
        maxLength={maxLength}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`dental-search-input ${icon ? "ltr:pl-10 rtl:pr-10" : "px-3"} ltr:pr-8 rtl:pl-8`}
      />
      {value && onClear ? (
        <button
          type="button"
          onClick={onClear}
          className="absolute top-1/2 -translate-y-1/2 ltr:right-3 rtl:left-3 text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
          aria-label={t("common.clearSearch", "Clear search")}
        >
          ✕
        </button>
      ) : null}
    </div>
  );
}

type TableFilterButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement>;

export function TableFilterButton({ className = "", children, ...props }: TableFilterButtonProps) {
  return (
    <button
      type="button"
      className={`inline-flex h-10 items-center gap-2 rounded-[10px] border border-gray-200 bg-surface px-3.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-white/[0.04] ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function TableToolbarDivider() {
  return <div className="hidden sm:block w-px h-6 bg-gray-200 dark:bg-gray-700" />;
}
