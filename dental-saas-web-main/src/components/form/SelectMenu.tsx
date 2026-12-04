"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { twMerge } from "tailwind-merge";
import { anchoredPopupStyle, useAnchoredPopup } from "@/components/common/useAnchoredPopup";
import { useLocale } from "@/hooks";

export type SelectMenuOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

export type SelectMenuProps = {
  /** Controlled value. Omit it to use `defaultValue` (internal state). */
  value?: string;
  defaultValue?: string;
  onChange: (value: string) => void;
  options: SelectMenuOption[];
  placeholder?: string;
  /** Defaults to true when there are more than 8 options. */
  searchable?: boolean;
  /** Extra classes for the trigger. Size overrides win; the open border stays. */
  className?: string;
  id?: string;
  name?: string;
  "aria-label"?: string;
  disabled?: boolean;
  required?: boolean;
  dir?: "ltr" | "rtl" | "auto";
};

function firstEnabled(options: SelectMenuOption[], start = 0, direction: 1 | -1 = 1): number {
  if (options.length === 0) return -1;
  const begin = direction === 1 ? start : start;
  for (let step = 0; step < options.length; step += 1) {
    const index = (begin + step * direction + options.length) % options.length;
    if (!options[index]?.disabled) return index;
  }
  return -1;
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      className={`shrink-0 stroke-gray-500 transition-transform duration-200 dark:stroke-gray-400 ${open ? "rotate-180" : ""}`}
      width="18"
      height="20"
      viewBox="0 0 18 20"
      fill="none"
      aria-hidden="true"
    >
      <path d="M4.3125 8.65625L9 13.3437L13.6875 8.65625" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Check() {
  return (
    <svg className="shrink-0" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3.5 8.5 6.5 11.5 12.5 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function SelectMenu({
  value,
  defaultValue = "",
  onChange,
  options,
  placeholder,
  searchable,
  className,
  id,
  name,
  "aria-label": ariaLabel,
  disabled = false,
  required = false,
  dir,
}: SelectMenuProps) {
  const { t } = useLocale();
  const generatedId = useId();
  const triggerId = id || generatedId;
  const listboxId = `${triggerId}-listbox`;
  const searchId = `${triggerId}-search`;

  const isControlled = value !== undefined;
  const [uncontrolledValue, setUncontrolledValue] = useState(defaultValue);
  const selectedValue = isControlled ? value : uncontrolledValue;

  const showSearch = searchable ?? options.length > 8;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    if (!showSearch) return options;
    const needle = query.trim().toLowerCase();
    if (!needle) return options;
    return options.filter((option) => option.label.toLowerCase().includes(needle));
  }, [options, query, showSearch]);

  const matched = options.find((option) => option.value === selectedValue);
  const display = matched ? matched.label : selectedValue || placeholder || "";
  const showingPlaceholder = !matched && !selectedValue;

  const activeIndex =
    highlightedIndex >= 0 && highlightedIndex < filtered.length && !filtered[highlightedIndex]?.disabled
      ? highlightedIndex
      : -1;
  const activeId = activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined;

  const close = () => {
    setOpen(false);
    setQuery("");
    setHighlightedIndex(-1);
  };

  const choose = (next: string) => {
    if (!isControlled) setUncontrolledValue(next);
    if (next !== selectedValue) onChange(next);
    close();
    triggerRef.current?.focus();
  };

  const openMenu = () => {
    if (disabled) return;
    const selectedIndex = options.findIndex((option) => option.value === selectedValue && !option.disabled);
    setQuery("");
    setHighlightedIndex(selectedIndex >= 0 ? selectedIndex : firstEnabled(options));
    setOpen(true);
  };

  const placement = useAnchoredPopup({
    open,
    triggerRef,
    rootRef,
    popupRef: listRef,
    onClose: close,
  });

  useEffect(() => {
    if (!open || !showSearch || !placement) return;
    searchRef.current?.focus();
  }, [open, showSearch, placement]);

  const move = (direction: 1 | -1) => {
    setHighlightedIndex((current) => {
      const start = current < 0 ? (direction === 1 ? -1 : 0) : current;
      return firstEnabled(filtered, start + direction, direction);
    });
  };

  const onTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) openMenu();
      else move(event.key === "ArrowDown" ? 1 : -1);
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      if (!open) openMenu();
      setHighlightedIndex(firstEnabled(filtered, 0, 1));
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      if (!open) openMenu();
      setHighlightedIndex(firstEnabled(filtered, filtered.length - 1, -1));
      return;
    }
    if (event.key === "Enter" && open && activeIndex >= 0) {
      event.preventDefault();
      choose(filtered[activeIndex].value);
    }
  };

  const onSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      move(event.key === "ArrowDown" ? 1 : -1);
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      setHighlightedIndex(firstEnabled(filtered, 0, 1));
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      setHighlightedIndex(firstEnabled(filtered, filtered.length - 1, -1));
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (activeIndex >= 0) choose(filtered[activeIndex].value);
    }
  };

  const menu =
    open && placement && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={listRef}
            data-select-menu=""
            data-placement={placement.placement}
            style={anchoredPopupStyle(placement)}
            className="print:hidden flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg dark:border-gray-800 dark:bg-gray-900"
            onMouseDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
            {showSearch ? (
              <div className="shrink-0 border-b border-gray-100 p-2 dark:border-gray-800">
                <input
                  ref={searchRef}
                  id={searchId}
                  type="text"
                  value={query}
                  dir={dir}
                  aria-label={t("common.search", "Search")}
                  aria-controls={listboxId}
                  aria-activedescendant={activeId}
                  placeholder={t("common.search", "Search")}
                  onChange={(event) => {
                    const nextQuery = event.target.value;
                    setQuery(nextQuery);
                    const needle = nextQuery.trim().toLowerCase();
                    const nextOptions = needle
                      ? options.filter((option) => option.label.toLowerCase().includes(needle))
                      : options;
                    setHighlightedIndex(firstEnabled(nextOptions));
                  }}
                  onKeyDown={onSearchKeyDown}
                  className="h-8 w-full rounded-md border border-gray-200 bg-white px-2.5 text-sm text-gray-800 outline-none focus:border-brand-500 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
                />
              </div>
            ) : null}
            {filtered.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-gray-500 dark:text-gray-400">
                {t("common.noMatches", "No matches")}
              </p>
            ) : (
              <ul
                id={listboxId}
                role="listbox"
                aria-label={ariaLabel}
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-1"
              >
                {filtered.map((option, index) => {
                  const selected = option.value === selectedValue;
                  const highlighted = index === activeIndex;
                  return (
                    <li
                      key={`${option.value}-${index}`}
                      id={`${listboxId}-opt-${index}`}
                      role="option"
                      data-value={option.value}
                      aria-selected={selected}
                      aria-disabled={option.disabled || undefined}
                      onMouseEnter={() => {
                        if (!option.disabled) setHighlightedIndex(index);
                      }}
                      onMouseDown={(event) => {
                        event.preventDefault();
                      }}
                      onClick={() => {
                        if (!option.disabled) choose(option.value);
                      }}
                      className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm ${
                        option.disabled
                          ? "cursor-not-allowed text-gray-300 dark:text-gray-600"
                          : selected
                            ? "bg-brand-50/50 font-medium text-brand-600 dark:bg-brand-950/30 dark:text-brand-400"
                            : highlighted
                              ? "bg-gray-100 text-gray-900 dark:bg-gray-800 dark:text-white"
                              : "text-gray-700 dark:text-gray-200"
                      }`}
                    >
                      <span dir={dir} className="truncate">{option.label}</span>
                      {selected ? <Check /> : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <div ref={rootRef} className="relative max-w-full">
      <input
        type="text"
        tabIndex={-1}
        aria-hidden="true"
        autoComplete="off"
        required={required}
        name={name}
        value={selectedValue}
        onChange={() => {}}
        onInvalid={(event) => {
          event.preventDefault();
          triggerRef.current?.focus();
        }}
        className="sr-only"
      />
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={open ? activeId : undefined}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={onTriggerKeyDown}
        className={twMerge(
          "flex h-10 w-full items-center justify-between gap-2 rounded-lg border bg-white ps-3 pe-2 text-start text-sm text-gray-800 transition-colors focus:outline-hidden dark:bg-gray-900 dark:text-white",
          open
            ? "border-brand-500 ring-2 ring-brand-500/10"
            : "border-gray-200 hover:border-gray-300 dark:border-gray-800 dark:hover:border-gray-700",
          className,
          showingPlaceholder && "text-gray-400 dark:text-gray-500",
          open && "border-brand-500 ring-2 ring-brand-500/10",
          disabled && "cursor-not-allowed opacity-50"
        )}
      >
        <span dir={dir} className="truncate">{display}</span>
        <Chevron open={open} />
      </button>
      {menu}
    </div>
  );
}
