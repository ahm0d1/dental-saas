"use client";

import React, { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PERMANENT_TOOTH_GROUPS, PRIMARY_TOOTH_GROUPS } from "../utils/dentition";
import { formatChartToothLabel, getChartToothNumber, getListedToothNumber, getToothLocationName } from "../utils/toothNames";
import { useLocale } from "@/hooks";
import { anchoredPopupStyle, useAnchoredPopup } from "@/components/common/useAnchoredPopup";
import { SearchIcon, ChevronDownIcon, CloseLineIcon } from "@/icons";

interface ToothSelectProps {
  value: string; // e.g. "16"
  onChange: (toothNumber: string) => void;
  placeholder?: string;
  className?: string;
  allowEmpty?: boolean;
}

const TOOTH_GROUPS = [...PERMANENT_TOOTH_GROUPS, ...PRIMARY_TOOTH_GROUPS];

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
    formatChartToothLabel(toothNumber).toLowerCase().includes(q)
  );
}

export const ToothSelect: React.FC<ToothSelectProps> = ({
  value,
  onChange,
  placeholder,
  className = "",
  allowEmpty = true,
}) => {
  const { t } = useLocale();
  const resolvedPlaceholder = placeholder ?? t("patientProfile.addTooth", "Select tooth (1–8)...");
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  const close = () => setIsOpen(false);

  const placement = useAnchoredPopup({
    open: isOpen,
    triggerRef,
    rootRef: containerRef,
    popupRef,
    onClose: close,
  });

  const choose = (toothNumber: string) => {
    onChange(toothNumber);
    setIsOpen(false);
    setSearchQuery("");
    triggerRef.current?.focus();
  };

  const filteredGroups = TOOTH_GROUPS.map((group) => ({
    ...group,
    numbers: group.numbers.filter((tNum) => toothMatchesQuery(tNum, searchQuery)),
  })).filter((group) => group.numbers.length > 0);

  const selectedName = value ? formatChartToothLabel(value) : "";

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      {/* Input box / Trigger */}
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => (isOpen ? close() : setIsOpen(true))}
        className={`w-full h-10 px-3 flex items-center justify-between rounded-lg border bg-white dark:bg-gray-900 cursor-pointer text-sm transition-colors ${
          value && allowEmpty ? "pe-16" : ""
        } ${
          isOpen
            ? "border-brand-500 ring-2 ring-brand-500/10"
            : "border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700"
        }`}
      >
        <span className={`truncate ${value ? "text-gray-900 dark:text-white font-medium" : "text-gray-400"}`}>
          {value ? selectedName : resolvedPlaceholder}
        </span>
        <ChevronDownIcon className={`w-4 h-4 shrink-0 text-gray-400 transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>
      {value && allowEmpty && (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onChange("");
          }}
          className="absolute end-8 top-1/2 z-10 -translate-y-1/2 p-1 hover:text-red-500 text-gray-400 rounded-md transition-colors"
        >
          <CloseLineIcon className="w-3.5 h-3.5 fill-current" />
        </button>
      )}

      {/* Dropdown Menu */}
      {isOpen && placement && typeof document !== "undefined"
        ? createPortal(
        <div
          ref={popupRef}
          data-anchored-popup=""
          style={anchoredPopupStyle(placement)}
          className="print:hidden max-h-60 overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-xl flex flex-col"
          onMouseDown={(event) => event.stopPropagation()}
        >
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
                onMouseDown={(event) => {
                  event.preventDefault();
                  choose("");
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
                        onMouseDown={(event) => {
                          event.preventDefault();
                          choose(tNum);
                        }}
                        className={`px-3 py-2 text-xs cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                          isSelected
                            ? "bg-brand-50 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300 font-bold"
                            : "hover:bg-gray-50 dark:hover:bg-gray-800/60 text-gray-700 dark:text-gray-200"
                        }`}
                      >
                        <span
                          className="font-mono text-sm font-bold text-gray-900 dark:text-white shrink-0"
                          title={getToothLocationName(tNum, "en")}
                        >
                          {getListedToothNumber(tNum)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>,
        document.body
      )
        : null}
    </div>
  );
};
