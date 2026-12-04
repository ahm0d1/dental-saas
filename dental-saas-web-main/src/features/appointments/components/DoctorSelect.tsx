"use client";

import React, { useEffect, useRef, useState, useId } from "react";
import { createPortal } from "react-dom";
import { Doctor } from "@/types";
import { doctorsApi } from "@/features/doctors/api/doctorsApi";
import { apiCache } from "@/lib/api";
import { BackendWorkingDayName } from "@/lib/workingDay";
import { useLocale } from "@/hooks";
import ToothSpinner from "@/components/common/ToothSpinner";
import { anchoredPopupStyle, useAnchoredPopup } from "@/components/common/useAnchoredPopup";
import { CloseLineIcon, UserIcon } from "@/icons";

export interface DoctorSelectProps {
  value: string;
  onChange: (doctorId: string) => void;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  id?: string;
  onAssignToMe?: () => void;
  isAssignedToMe?: boolean;
  /** When set, loads GET /doctors?day= (API order + works_on_day flags). */
  workingDay?: BackendWorkingDayName | null;
}

export const DoctorSelect: React.FC<DoctorSelectProps> = ({
  value,
  onChange,
  required = false,
  disabled = false,
  placeholder,
  className = "",
  id,
  onAssignToMe,
  isAssignedToMe = false,
  workingDay,
}) => {
  const { t } = useLocale();
  const generatedId = useId();
  const inputId = id || generatedId;
  const listboxId = `${inputId}-listbox`;

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);

  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const filterByWorkingDay = workingDay !== undefined;

  useEffect(() => {
    let cancelled = false;

    if (!filterByWorkingDay) {
      setIsLoading(true);
      apiCache
        .getOrFetch<Doctor[]>("picker:doctors", () => doctorsApi.getDoctors())
        .then((data) => {
          if (!cancelled) {
            setDoctors(Array.isArray(data) ? data : []);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setDoctors([]);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setIsLoading(false);
          }
        });
      return () => {
        cancelled = true;
      };
    }

    if (!workingDay) {
      setDoctors([]);
      setIsLoading(false);
      return () => {
        cancelled = true;
      };
    }

    setIsLoading(true);
    doctorsApi
      .getDoctors({ day: workingDay })
      .then((data) => {
        if (!cancelled) {
          setDoctors(Array.isArray(data) ? data : []);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDoctors([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [filterByWorkingDay, workingDay]);

  const selectedDoctor = doctors.find((d) => d.id === value);

  useEffect(() => {
    if (!isOpen) {
      setQuery(selectedDoctor ? selectedDoctor.name : "");
    }
  }, [selectedDoctor, isOpen, value]);

  const close = () => {
    setIsOpen(false);
    setHighlightedIndex(-1);
    setQuery(selectedDoctor ? selectedDoctor.name : "");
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

  const filteredDoctors =
    query.trim() === ""
      ? doctors
      : doctors.filter((doctor) =>
          doctor.name.toLowerCase().includes(query.trim().toLowerCase())
        );

  const handleSelectDoctor = (doctor: Doctor) => {
    onChange(doctor.id);
    setQuery(doctor.name);
    setIsOpen(false);
    setHighlightedIndex(-1);
    inputRef.current?.focus();
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange("");
    setQuery("");
    setIsOpen(false);
    setHighlightedIndex(-1);
    inputRef.current?.focus();
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setQuery(e.target.value);
    if (!isOpen) {
      setIsOpen(true);
    }
    setHighlightedIndex(0);
  };

  const handleInputFocus = () => {
    if (!disabled) {
      setIsOpen(true);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(0);
      } else {
        setHighlightedIndex((prev) =>
          prev < filteredDoctors.length - 1 ? prev + 1 : 0
        );
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(filteredDoctors.length - 1);
      } else {
        setHighlightedIndex((prev) =>
          prev > 0 ? prev - 1 : filteredDoctors.length - 1
        );
      }
    } else if (e.key === "Enter") {
      if (isOpen && highlightedIndex >= 0 && filteredDoctors[highlightedIndex]) {
        e.preventDefault();
        handleSelectDoctor(filteredDoctors[highlightedIndex]);
      }
    }
  };

  const showOffDayHint = (doctor: Doctor) =>
    filterByWorkingDay && doctor.works_on_day === false;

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
        <div className="absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400 dark:text-gray-500">
          <UserIcon className="w-4 h-4 fill-current" />
        </div>

        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          disabled={disabled}
          value={query}
          onChange={handleInputChange}
          onFocus={handleInputFocus}
          onKeyDown={handleKeyDown}
          placeholder={
            placeholder ||
            t("appointments.doctorPlaceholder", "Search or select doctor...")
          }
          className={`w-full h-10 ps-9 pe-24 text-sm rounded-lg border bg-white dark:bg-gray-900 text-gray-800 dark:text-white transition-colors focus:outline-hidden ${
            isOpen
              ? "border-brand-500 ring-2 ring-brand-500/10"
              : "border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700"
          } ${disabled ? "opacity-50 cursor-not-allowed" : ""}`}
        />

        <div className="absolute end-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
          {onAssignToMe && !isAssignedToMe && !value && (
            <button
              type="button"
              onClick={() => {
                onAssignToMe();
                setIsOpen(false);
              }}
              className="text-xs font-medium text-brand-600 hover:text-brand-700 dark:text-brand-400 bg-brand-50 dark:bg-brand-950/40 hover:bg-brand-100 dark:hover:bg-brand-950/60 px-2 py-0.5 rounded transition-colors whitespace-nowrap"
            >
              {t("appointments.assignToMe", "Assign to Me")}
            </button>
          )}

          {isLoading && <ToothSpinner size={16} />}

          {value && !disabled && (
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
              else setIsOpen(true);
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
          {isLoading ? (
            <div className="py-4 text-center text-xs text-gray-500 dark:text-gray-400 flex items-center justify-center gap-2">
              <ToothSpinner size={16} />
              <span>{t("appointments.loadingDoctors", "Loading doctors...")}</span>
            </div>
          ) : filteredDoctors.length === 0 ? (
            <div className="py-4 px-3 text-center text-xs text-gray-500 dark:text-gray-400">
              <p>{t("appointments.noDoctorsFound", "No doctors found")}</p>
              {query && (
                <p className="mt-0.5 text-[11px] text-gray-400 dark:text-gray-500">
                  {t("common.tryDifferentSearch", "Try searching with a different name")}
                </p>
              )}
            </div>
          ) : (
            <ul id={listboxId} role="listbox" aria-label={t("appointments.assignedDoctor", "Doctor")}>
              {filteredDoctors.map((doctor, index) => {
                const isSelected = doctor.id === value;
                const isHighlighted = index === highlightedIndex;
                const offDay = showOffDayHint(doctor);

                return (
                  <li
                    key={doctor.id}
                    id={`${listboxId}-opt-${index}`}
                    role="option"
                    aria-selected={isSelected}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelectDoctor(doctor);
                    }}
                    onMouseEnter={() => setHighlightedIndex(index)}
                    className={`px-3 py-2 text-sm cursor-pointer flex items-center transition-colors ${
                      isHighlighted
                        ? "bg-gray-100 dark:bg-gray-800 text-gray-900 dark:text-white"
                        : offDay
                          ? "text-gray-500 dark:text-gray-400"
                          : "text-gray-700 dark:text-gray-200"
                    } ${
                      isSelected
                        ? "font-medium text-brand-600 dark:text-brand-400 bg-brand-50/50 dark:bg-brand-950/30"
                        : ""
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                          isSelected
                            ? "bg-brand-100 text-brand-600 dark:bg-brand-900/60 dark:text-brand-300"
                            : "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400"
                        }`}
                      >
                        <UserIcon className="w-5 h-5 fill-current" />
                      </div>
                      <span className="truncate">
                        {doctor.name}
                        {offDay && (
                          <span className="ms-1.5 text-[11px] font-normal text-gray-400 dark:text-gray-500">
                            ({t("appointments.notScheduledToday", "not scheduled today")})
                          </span>
                        )}
                      </span>
                    </div>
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
};
