"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FormField } from "@/components/common/FormField";
import { useLocale } from "@/hooks";
import { patientsApi } from "../api/patientsApi";
import { Patient } from "@/types";

const inputClassName =
  "w-full h-11 px-3 py-2 text-sm rounded-[10px] border border-gray-200 bg-gray-50 dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:bg-white dark:focus:bg-gray-900 focus:outline-hidden";

interface PhoneFieldProps {
  label: string;
  required?: boolean;
  error?: string | string[];
  value: string;
  onChange: (value: string) => void;
  excludePatientId?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

export const PhoneField: React.FC<PhoneFieldProps> = ({
  label,
  required,
  error,
  value,
  onChange,
  excludePatientId,
  inputRef,
}) => {
  const { t } = useLocale();
  const [duplicate, setDuplicate] = useState<Patient | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const checkDuplicate = (phone: string) => {
    const trimmed = phone.trim();
    if (trimmed.length < 5) {
      setDuplicate(null);
      return;
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      const reqId = ++requestIdRef.current;
      try {
        const result = await patientsApi.getPatients({ search: trimmed, per_page: 5 });
        if (reqId !== requestIdRef.current) return;
        const normalized = trimmed.replace(/\s+/g, "");
        const match = result.items.find((p: Patient) => {
          if (excludePatientId && p.id === excludePatientId) return false;
          const pPhone = (p.phone || "").replace(/\s+/g, "");
          return pPhone === normalized || p.phone === trimmed;
        });
        setDuplicate(match ?? null);
      } catch {
        if (reqId === requestIdRef.current) setDuplicate(null);
      }
    }, 400);
  };

  return (
    <FormField label={label} required={required} error={error}>
      <input
        ref={inputRef}
        type="tel"
        inputMode="numeric"
        required={required}
        maxLength={11}
        pattern="[0-9]{1,11}"
        value={value}
        onChange={(e) => {
          onChange(e.target.value.replace(/\D/g, "").slice(0, 11));
          setDuplicate(null);
        }}
        onBlur={() => checkDuplicate(value)}
        placeholder={t("patients.phonePlaceholder", "e.g. 01001234567")}
        className={inputClassName}
        autoComplete="tel"
      />
      {duplicate && (
        <p className="text-xs text-amber-800 dark:text-amber-300 mt-1" role="status">
          {t("patients.phoneDuplicateNotice", "A patient with this number exists: {name}").replace(
            "{name}",
            duplicate.full_name,
          )}{" "}
          <Link
            href={`/patients/${duplicate.id}`}
            className="font-medium text-brand-600 dark:text-brand-400 hover:underline"
          >
            {t("patients.openPatientFile", "Open file")}
          </Link>
        </p>
      )}
    </FormField>
  );
};
