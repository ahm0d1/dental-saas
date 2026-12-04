"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { patientsApi } from "@/features/patients/api/patientsApi";
import { useLocale } from "@/hooks";
import type { Patient } from "@/types";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export const PatientProfileSearch: React.FC = () => {
  const { t } = useLocale();
  const router = useRouter();
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Patient[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typingInField =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;
      if (event.key === "/" && !typingInField && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const term = query.trim();
    if (term.length < 1) {
      setResults([]);
      setLoading(false);
      setActiveIndex(0);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      patientsApi
        .getPatients({ search: term, per_page: 8 })
        .then((res) => {
          if (cancelled) return;
          setResults(res.items ?? []);
          setActiveIndex(0);
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setFocused(false);
      }
    };
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, []);

  const openProfile = (patient: Patient) => {
    setOpen(false);
    setQuery("");
    setResults([]);
    inputRef.current?.blur();
    router.push(`/patients/${patient.id}`);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
      return;
    }
    if (!open || results.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % results.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => (index - 1 + results.length) % results.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const patient = results[activeIndex];
      if (patient) openProfile(patient);
    }
  };

  const showPanel = open && query.trim().length > 0;

  return (
    <div ref={rootRef} className="relative w-full max-w-[480px]">
      <label htmlFor={listId} className="sr-only">
        {t("patients.headerSearchPlaceholder", "Search patients...")}
      </label>
      <div
        className={`group flex h-11 items-center gap-2.5 rounded-full border bg-white px-3.5 shadow-theme-xs transition-all duration-200 dark:bg-gray-900 ${
          focused
            ? "border-brand-400 ring-4 ring-brand-500/15 dark:border-brand-500"
            : "border-gray-200 hover:border-gray-300 dark:border-gray-800 dark:hover:border-gray-700"
        }`}
      >
        <svg
          className={`h-[18px] w-[18px] shrink-0 transition-colors ${
            focused ? "text-brand-500 dark:text-brand-400" : "text-gray-400"
          }`}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden
        >
          <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
          <path d="M20 20L16.5 16.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input
          id={listId}
          ref={inputRef}
          type="text"
          value={query}
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={`${listId}-list`}
          aria-autocomplete="list"
          autoComplete="off"
          placeholder={t("patients.headerSearchPlaceholder", "Search patients...")}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            setFocused(true);
            setOpen(true);
          }}
          onBlur={() => setFocused(false)}
          onKeyDown={onKeyDown}
          className="min-w-0 flex-1 bg-transparent text-sm text-gray-800 outline-none placeholder:text-gray-400 dark:text-white dark:placeholder:text-gray-500"
        />
        {query ? (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setResults([]);
              inputRef.current?.focus();
            }}
            className="flex h-6 w-6 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800 dark:hover:text-gray-300"
            aria-label={t("common.clear", "Clear")}
          >
            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        ) : (
          <kbd className="hidden shrink-0 rounded-md border border-gray-200 bg-gray-50 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-gray-400 sm:inline-flex dark:border-gray-700 dark:bg-gray-800 dark:text-gray-500">
            /
          </kbd>
        )}
      </div>

      {showPanel && (
        <div
          id={`${listId}-list`}
          role="listbox"
          className="absolute inset-x-0 top-[calc(100%+8px)] z-50 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-theme-lg dark:border-gray-800 dark:bg-gray-900"
        >
          {loading && results.length === 0 ? (
            <p className="px-4 py-3.5 text-sm text-gray-500">{t("common.loading", "Loading...")}</p>
          ) : results.length === 0 ? (
            <p className="px-4 py-3.5 text-sm text-gray-500">
              {t("patients.headerSearchEmpty", "No patients match that search")}
            </p>
          ) : (
            <ul className="max-h-80 overflow-y-auto py-1.5">
              {results.map((patient, index) => {
                const active = index === activeIndex;
                return (
                  <li key={patient.id} role="option" aria-selected={active}>
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => openProfile(patient)}
                      className={`flex w-full items-center gap-3 px-3 py-2.5 text-start transition-colors ${
                        active ? "bg-brand-50 dark:bg-brand-950/50" : "hover:bg-gray-50 dark:hover:bg-gray-800/80"
                      }`}
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-500 text-xs font-bold text-white">
                        {initials(patient.full_name)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-gray-900 dark:text-white">
                          {patient.full_name}
                        </span>
                        <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                          {patient.phone || "—"}
                        </span>
                      </span>
                      <span className="hidden text-[11px] font-medium text-brand-600 sm:inline dark:text-brand-300">
                        {t("patients.headerSearchOpen", "Open profile")}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
