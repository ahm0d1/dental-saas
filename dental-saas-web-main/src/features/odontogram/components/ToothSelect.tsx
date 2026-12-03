"use client";

import React, { useEffect, useRef, useState } from "react";
import { formatChartToothLabel, getChartToothNumber, getToothLocationName } from "../utils/toothNames";
import { useLocale } from "@/hooks";
import { SearchIcon, ChevronDownIcon, CloseLineIcon } from "@/icons";

interface ToothSelectProps {
  value: string; // e.g. "16"
  onChange: (toothNumber: string) => void;
  placeholder?: string;
  className?: string;
  allowEmpty?: boolean;
}

const TOOTH_GROUPS = [
  { labelKey: "odontogram.q1", fallback: "Upper Right", numbers: ["11", "12", "13", "14", "15", "16", "17", "18"] },
  { labelKey: "odontogram.q2", fallback: "Upper Left", numbers: ["21", "22", "23", "24", "25", "26", "27", "28"] },
  { labelKey: "odontogram.q3", fallback: "Lower Left", numbers: ["31", "32", "33", "34", "35", "36", "37", "38"] },
  { labelKey: "odontogram.q4", fallback: "Lower Right", numbers: ["41", "42", "43", "44", "45", "46", "47", "48"] },
] as const;

function toothMatchesQuery(toothNumber: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const chart = getChartToothNumber(toothNumber);
  const locations = [getToothLocationName(toothNumber, "en"), getToothLocationName(toothNumber, "ar")].map((name) =>
    name.toLowerCase()
  );
  if (/^[1-8]$/.test(q)) return chart === q || locations.some((name) => name.includes(q));
  return (
    toothNumber === q ||
    locations.some((name) => name.includes(q)) ||
    formatChartToothLabel(toothNumber, "en").toLowerCase().includes(q) ||
    formatChartToothLabel(toothNumber, "ar").toLowerCase().includes(q)
  );
}

export const ToothSelect: React.FC<ToothSelectProps> = ({
  value,
  onChange,
  placeholder,
  className = "",
  allowEmpty = true,
}) => {
  const { t, locale } = useLocale();
  const resolvedPlaceholder = placeholder ?? t("patientProfile.addTooth", "Select tooth (1–8)...");
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filteredGroups = TOOTH_GROUPS.map((group) => ({
    ...group,
    numbers: group.numbers.filter((tNum) => toothMatchesQuery(tNum, searchQuery)),
  })).filter((group) => group.numbers.length > 0);

  const selectedName = value ? formatChartToothLabel(value, locale) : "";

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      {/* Input box / Trigger */}
      <div
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full h-10 px-3 flex items-center justify-between rounded-lg border bg-white dark:bg-gray-900 cursor-pointer text-sm transition-colors ${
          isOpen
            ? "border-brand-500 ring-2 ring-brand-500/10"
            : "border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700"
        }`}
      >
        <span className={`truncate ${value ? "text-gray-900 dark:text-white font-medium" : "text-gray-400"}`}>
          {value ? selectedName : resolvedPlaceholder}
        </span>

        <div className="flex items-center gap-1 shrink-0 ms-2">
          {value && allowEmpty && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange("");
              }}
              className="p-1 hover:text-red-500 text-gray-400 rounded-md transition-colors"
            >
              <CloseLineIcon className="w-3.5 h-3.5 fill-current" />
            </button>
          )}
          <ChevronDownIcon className={`w-4 h-4 text-gray-400 transition-transform ${isOpen ? "rotate-180" : ""}`} />
        </div>
      </div>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute z-50 left-0 right-0 mt-1.5 max-h-60 overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-xl flex flex-col">
          {/* Search Bar */}
          <div className="p-2 border-b border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-800/40">
            <div className="relative flex items-center">
              <SearchIcon className="w-3.5 h-3.5 text-gray-400 absolute start-2.5 pointer-events-none fill-current" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t("patientProfile.searchTooth", "Search 1–8 or name...")}
                className="w-full ps-8 pe-3 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-white focus:outline-none focus:border-brand-500"
              />
            </div>
          </div>

          {/* Options List */}
          <div className="overflow-y-auto py-1 divide-y divide-gray-50 dark:divide-gray-800/60 max-h-48">
            {allowEmpty && (
              <div
                onClick={() => {
                  onChange("");
                  setIsOpen(false);
                }}
                className={`px-3 py-2 text-xs cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 ${
                  !value ? "font-semibold bg-gray-50 dark:bg-gray-800/50" : ""
                }`}
              >
                {t("patientProfile.noSpecificTooth", "No specific tooth")}
              </div>
            )}

            {filteredGroups.length === 0 ? (
              <div className="py-4 text-center text-xs text-gray-400">
                {t("patientProfile.noToothMatch", "No matching tooth")}
              </div>
            ) : (
              filteredGroups.map((group) => (
                <div key={group.labelKey}>
                  <div className="px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wide text-gray-400">
                    {t(group.labelKey, group.fallback)}
                  </div>
                  {group.numbers.map((tNum) => {
                    const isSelected = value === tNum;
                    return (
                      <div
                        key={tNum}
                        onClick={() => {
                          onChange(tNum);
                          setIsOpen(false);
                          setSearchQuery("");
                        }}
                        className={`px-3 py-2 text-xs cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                          isSelected
                            ? "bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300 font-bold"
                            : "hover:bg-gray-50 dark:hover:bg-gray-800/60 text-gray-700 dark:text-gray-200"
                        }`}
                      >
                        <span className="font-mono text-sm font-bold text-gray-900 dark:text-white shrink-0">
                          #{getChartToothNumber(tNum)}
                        </span>
                        <span className="text-gray-500 text-[11px] truncate text-end">
                          {getToothLocationName(tNum, locale)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
