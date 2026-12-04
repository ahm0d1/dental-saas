"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import ToothSpinner from "@/components/common/ToothSpinner";
import { anchoredPopupStyle, useAnchoredPopup } from "@/components/common/useAnchoredPopup";
import { CloseLineIcon } from "@/icons";
import { useLocale } from "@/hooks";

export interface SearchableComboboxProps<T> {
  id?: string;
  value: string;
  onChange: (value: string, option: T | null) => void;
  options: T[];
  getOptionValue: (option: T) => string;
  getOptionLabel: (option: T) => string;
  getOptionSearchText?: (option: T) => string;
  /** Shown in the input when `value` is set but the option is not in `options`. */
  selectedDisplayLabel?: string;
  isLoading?: boolean;
  disabled?: boolean;
  required?: boolean;
  clearable?: boolean;
  ariaLabel: string;
  placeholder?: string;
  emptyMessage: string;
  emptySearchHint?: string;
  loadingMessage?: string;
  leadingIcon?: React.ReactNode;
  className?: string;
  /** When false, parent supplies pre-filtered `options` (e.g. async patient search). */
  filterLocally?: boolean;
  onQueryChange?: (query: string) => void;
  renderOption?: (option: T, state: { selected: boolean; highlighted: boolean }) => React.ReactNode;
  /** After selection, clear the typed query (quick-pick flows). */
  resetQueryOnSelect?: boolean;
  onOpenChange?: (open: boolean) => void;
  dir?: "auto" | "ltr" | "rtl";
}

export function SearchableCombobox<T>({
  id,
  value,
  onChange,
  options,
  getOptionValue,
  getOptionLabel,
  getOptionSearchText,
  selectedDisplayLabel,
  isLoading = false,
  disabled = false,
  required = false,
  clearable = true,
  ariaLabel,
  placeholder,
  emptyMessage,
  emptySearchHint,
  loadingMessage,
  leadingIcon,
  className = "",
  filterLocally = true,
  onQueryChange,
  renderOption,
  resetQueryOnSelect = false,
  onOpenChange,
  dir,
}: SearchableComboboxProps<T>) {
  const { t } = useLocale();
  const generatedId = useId();
  const inputId = id || generatedId;
  const listboxId = `${inputId}-listbox`;

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const selectedOption = useMemo(
    () => options.find((option) => getOptionValue(option) === value) ?? null,
    [options, value, getOptionValue]
  );

  const closedLabel =
    selectedOption != null
      ? getOptionLabel(selectedOption)
      : selectedDisplayLabel && value
        ? selectedDisplayLabel
        : "";

  useEffect(() => {
    if (!isOpen) {
      setQuery(closedLabel);
    }
  }, [closedLabel, isOpen]);

  const filteredOptions = useMemo(() => {
    if (!filterLocally) {
      return options;
    }
    const q = query.trim().toLowerCase();
    if (!q || (closedLabel && query === closedLabel)) {
      return options;
    }
    const searchFor = (option: T) => {
      const text = getOptionSearchText?.(option) ?? getOptionLabel(option);
      return text.toLowerCase().includes(q);
    };
    return options.filter(searchFor);
  }, [options, query, filterLocally, isOpen, closedLabel, getOptionLabel, getOptionSearchText]);

  const setOpen = (open: boolean) => {
    setIsOpen(open);
    onOpenChange?.(open);
  };

  // Escape is stopped in the capture phase, so restoring the label has to live here.
  const close = () => {
    setOpen(false);
    setHighlightedIndex(-1);
    setQuery(closedLabel);
  };

  const placement = useAnchoredPopup({
    open: isOpen,
    triggerRef: inputRef,
    rootRef: containerRef,
    popupRef,
    onClose: close,
  });

  useEffect(() => {
    if (!isOpen || highlightedIndex < 0) return;
    document.getElementById(`${listboxId}-opt-${highlightedIndex}`)?.scrollIntoView?.({ block: "nearest" });
  }, [highlightedIndex, isOpen, listboxId, placement]);

  const handleSelect = (option: T) => {
    const nextValue = getOptionValue(option);
    onChange(nextValue, option);
    setOpen(false);
    setHighlightedIndex(-1);
    if (resetQueryOnSelect) {
      setQuery("");
    } else {
      setQuery(getOptionLabel(option));
    }
    inputRef.current?.focus();
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange("", null);
    setQuery("");
    setOpen(false);
    setHighlightedIndex(-1);
    inputRef.current?.focus();
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    setQuery(next);
    onQueryChange?.(next);
    if (!isOpen) {
      setOpen(true);
    }
    setHighlightedIndex(0);
  };

  const handleInputFocus = () => {
    if (!disabled) {
      setOpen(true);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!isOpen) {
        setOpen(true);
        setHighlightedIndex(0);
      } else {
        setHighlightedIndex((prev) => (prev < filteredOptions.length - 1 ? prev + 1 : 0));
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!isOpen) {
        setOpen(true);
        setHighlightedIndex(filteredOptions.length - 1);
      } else {
        setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : filteredOptions.length - 1));
      }
    } else if (e.key === "Enter") {
      if (isOpen && highlightedIndex >= 0 && filteredOptions[highlightedIndex]) {
        e.preventDefault();
        handleSelect(filteredOptions[highlightedIndex]);
      }
    }
  };

  const showClear = clearable && !!value && !disabled;

  return (
    <div ref={containerRef} className={`relative w-full ${className}`}>
      <input
        type="text"
        tabIndex={-1}
        aria-hidden="true"
        required={required}
        value={value}
        onChange={() => {}}
        className="sr-only"
      />

      <div className="relative flex items-center">
        {leadingIcon && (
          <div className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-gray-500">
            {leadingIcon}
          </div>
        )}

        <input
          ref={inputRef}
          id={inputId}
          type="text"
          dir={dir}
          role="combobox"
          aria-label={ariaLabel}
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          disabled={disabled}
          value={query}
          onChange={handleInputChange}
          onFocus={handleInputFocus}
          onClick={() => {
            if (!disabled) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={`w-full h-10 text-sm rounded-lg border bg-white dark:bg-gray-900 text-gray-800 dark:text-white transition-colors focus:outline-hidden ${
            leadingIcon ? "ps-9" : "ps-3"
          } pe-16 ${
            isOpen
              ? "border-brand-500 ring-2 ring-brand-500/10"
              : "border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700"
          } ${disabled ? "opacity-50 cursor-not-allowed" : ""}`}
        />

        <div className="absolute end-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
          {isLoading && <ToothSpinner size={16} />}

          {showClear && (
            <button
              type="button"
              onClick={handleClear}
              title={t("common.clear", "Clear")}
              className="p-1 rounded-md text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            >
              <CloseLineIcon className="w-3.5 h-3.5 fill-current" />
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            onClick={() => {
              if (disabled) return;
              if (isOpen) close();
              else setOpen(true);
              inputRef.current?.focus();
            }}
            className="p-1 rounded-md text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
          >
            <svg
              className={`stroke-gray-500 dark:stroke-gray-400 transition-transform duration-200 ${
                isOpen ? "rotate-180" : ""
              }`}
              width="18"
              height="20"
              viewBox="0 0 18 20"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M4.3125 8.65625L9 13.3437L13.6875 8.65625"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      </div>

      {isOpen && placement && typeof document !== "undefined"
        ? createPortal(
        <div
          ref={popupRef}
          data-anchored-popup=""
          style={anchoredPopupStyle(placement)}
          className="print:hidden max-h-60 overflow-y-auto rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 shadow-lg py-1"
          onMouseDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          {isLoading && filteredOptions.length === 0 ? (
            <div className="py-4 text-center text-xs text-gray-500 dark:text-gray-400 flex items-center justify-center gap-2">
              <ToothSpinner size={16} />
              <span>{loadingMessage ?? t("common.loading", "Loading...")}</span>
            </div>
          ) : filteredOptions.length === 0 ? (
            <div className="py-4 px-3 text-center text-xs text-gray-500 dark:text-gray-400">
              <p>{emptyMessage}</p>
              {query.trim() && emptySearchHint && (
                <p className="mt-0.5 text-[11px] text-gray-400 dark:text-gray-500">{emptySearchHint}</p>
              )}
            </div>
          ) : (
            <ul id={listboxId} role="listbox" aria-label={ariaLabel}>
              {filteredOptions.map((option, index) => {
                const optionValue = getOptionValue(option);
                const isSelected = optionValue === value;
                const isHighlighted = index === highlightedIndex;

                return (
                  <li
                    key={optionValue}
                    id={`${listboxId}-opt-${index}`}
                    role="option"
                    aria-selected={isSelected}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelect(option);
                    }}
                    onMouseEnter={() => setHighlightedIndex(index)}
                    className={`px-3 py-2 text-sm cursor-pointer transition-colors ${
                      isHighlighted
                        ? "bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-white"
                        : "text-gray-700 dark:text-gray-200"
                    } ${
                      isSelected
                        ? "font-medium text-brand-600 dark:text-brand-400 bg-brand-50/50 dark:bg-brand-950/30"
                        : ""
                    }`}
                  >
                    <span dir={dir} className="block min-w-0">
                      {renderOption
                        ? renderOption(option, { selected: isSelected, highlighted: isHighlighted })
                        : getOptionLabel(option)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>,
        document.body
      )
        : null}
    </div>
  );
}
