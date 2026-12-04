"use client";

import React, { useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { anchoredPopupStyle, useAnchoredPopup } from "@/components/common/useAnchoredPopup";

const inputClassName =
  "w-full h-11 px-3 py-2 text-sm rounded-[10px] border border-gray-200 bg-gray-50 dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:bg-white dark:focus:bg-gray-900 focus:outline-hidden";

interface AddressFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** Addresses already used in the clinic, most used first. */
  suggestions: string[];
  placeholder?: string;
  required?: boolean;
}

/** Free-text address input that also offers the clinic's previously used addresses. */
export const AddressField: React.FC<AddressFieldProps> = ({
  value,
  onChange,
  suggestions,
  placeholder,
  required,
}) => {
  const listboxId = `${useId()}-address-listbox`;
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  const matches = useMemo(() => {
    const q = value.trim().toLowerCase();
    return suggestions.filter((s) => {
      const text = s.toLowerCase();
      return text !== q && text.includes(q);
    });
  }, [suggestions, value]);

  const showList = isOpen && matches.length > 0;

  const close = () => {
    setIsOpen(false);
    setHighlightedIndex(-1);
  };

  const placement = useAnchoredPopup({
    open: isOpen,
    triggerRef: inputRef,
    rootRef: containerRef,
    popupRef,
    onClose: close,
  });

  const select = (address: string) => {
    onChange(address);
    close();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (matches.length === 0) return;
      e.preventDefault();
      setIsOpen(true);
      const last = matches.length - 1;
      setHighlightedIndex((prev) => {
        if (e.key === "ArrowDown") return prev < last ? prev + 1 : 0;
        return prev > 0 ? prev - 1 : last;
      });
    } else if (e.key === "Enter") {
      if (showList && matches[highlightedIndex]) {
        e.preventDefault();
        select(matches[highlightedIndex]);
      }
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <input
        ref={inputRef}
        data-field="address"
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listboxId}
        aria-activedescendant={
          showList && highlightedIndex >= 0 ? `${listboxId}-${highlightedIndex}` : undefined
        }
        required={required}
        maxLength={255}
        autoComplete="off"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setIsOpen(true);
          setHighlightedIndex(-1);
        }}
        onFocus={() => setIsOpen(true)}
        onClick={() => setIsOpen(true)}
        onBlur={close}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className={inputClassName}
      />

      {showList && placement && typeof document !== "undefined"
        ? createPortal(
        <div
          ref={popupRef}
          data-anchored-popup=""
          style={anchoredPopupStyle(placement)}
          className="print:hidden"
          onMouseDown={(event) => event.stopPropagation()}
        >
        <ul
          id={listboxId}
          role="listbox"
          className="max-h-60 overflow-y-auto rounded-[10px] border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 shadow-lg py-1"
        >
          {matches.map((address, index) => (
            <li
              key={address}
              id={`${listboxId}-${index}`}
              role="option"
              aria-selected={index === highlightedIndex}
              onMouseDown={(e) => {
                e.preventDefault();
                select(address);
              }}
              onMouseEnter={() => setHighlightedIndex(index)}
              className={`px-3 py-2 text-sm cursor-pointer transition-colors ${
                index === highlightedIndex
                  ? "bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-white"
                  : "text-gray-700 dark:text-gray-200"
              }`}
            >
              {address}
            </li>
          ))}
        </ul>
        </div>,
        document.body
      )
        : null}
    </div>
  );
};
