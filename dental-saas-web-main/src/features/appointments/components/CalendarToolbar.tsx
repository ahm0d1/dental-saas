"use client";

import React from "react";
import { CalenderIcon, ChevronLeftIcon, SearchIcon } from "@/icons";

export type CalendarToolbarTab = {
  id: string;
  label: string;
};

/**
 * The date and view controls from the clinic calendar.
 * The staff calendar and the public booking calendar both render this.
 */
export function CalendarToolbar({
  title,
  tabs,
  activeTab,
  onTabChange,
  dateLabel,
  onPrevious,
  onNext,
  onToday,
  todayLabel,
  previousLabel,
  nextLabel,
  isRTL,
  search,
  subtitle,
  trailing,
}: {
  title: string;
  tabs: CalendarToolbarTab[];
  activeTab: string;
  onTabChange: (id: string) => void;
  dateLabel: string;
  onPrevious: () => void;
  onNext: () => void;
  onToday: () => void;
  todayLabel: string;
  previousLabel: string;
  nextLabel: string;
  isRTL: boolean;
  search?: {
    value: string;
    onChange: (value: string) => void;
    placeholder: string;
  };
  subtitle?: React.ReactNode;
  trailing?: React.ReactNode;
}) {
  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-6 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="text-brand-500 flex items-center justify-center">
              <CalenderIcon className="w-7 h-7 fill-current" />
            </div>
            <div className="min-w-0">
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white tracking-tight">
                {title}
              </h1>
              {subtitle ? <div className="mt-1.5">{subtitle}</div> : null}
            </div>
          </div>

          {tabs.length > 0 ? (
          <nav className="flex items-center gap-2 sm:gap-4 border-b sm:border-b-0 border-gray-200 dark:border-gray-800 pb-1 sm:pb-0">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`text-sm font-semibold transition-all cursor-pointer px-2 py-1 rounded-md ${
                  activeTab === tab.id
                    ? "text-brand-500 font-bold border-b-2 border-brand-500 rounded-b-none dark:text-brand-400 dark:border-brand-400"
                    : "text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>
          ) : null}
        </div>

        {search ? (
          <div className="w-full sm:w-72 relative">
            <span className="absolute inset-y-0 start-0 ps-3 flex items-center pointer-events-none text-gray-400">
              <SearchIcon className="w-4 h-4" />
            </span>
            <input
              type="text"
              value={search.value}
              onChange={(event) => search.onChange(event.target.value)}
              placeholder={search.placeholder}
              className="w-full h-10 ps-9 pe-3 text-xs sm:text-sm rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-850 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-hidden focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 transition-all shadow-2xs"
            />
          </div>
        ) : null}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-1">
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-2xs p-1">
            <button
              type="button"
              onClick={onPrevious}
              title={previousLabel}
              aria-label={previousLabel}
              className="p-1.5 rounded-lg text-gray-500 hover:text-gray-800 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-white dark:hover:bg-gray-800 transition-colors"
            >
              <ChevronLeftIcon className={`w-4 h-4 ${isRTL ? "rotate-180" : ""}`} />
            </button>

            <span
              dir="auto"
              className="px-3.5 text-xs sm:text-sm font-semibold text-gray-800 dark:text-gray-200 min-w-[150px] text-center select-none"
            >
              {dateLabel}
            </span>

            <button
              type="button"
              onClick={onNext}
              title={nextLabel}
              aria-label={nextLabel}
              className="p-1.5 rounded-lg text-gray-500 hover:text-gray-800 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-white dark:hover:bg-gray-800 transition-colors"
            >
              <ChevronLeftIcon className={`w-4 h-4 ${isRTL ? "" : "rotate-180"}`} />
            </button>
          </div>

          <button
            type="button"
            onClick={onToday}
            className="px-3 py-2 text-xs font-semibold rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors shadow-2xs"
          >
            {todayLabel}
          </button>
        </div>

        {trailing}
      </div>
    </>
  );
}
