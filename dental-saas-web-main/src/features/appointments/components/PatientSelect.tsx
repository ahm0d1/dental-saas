"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Patient } from "@/types";
import { patientsApi } from "@/features/patients/api/patientsApi";
import { PatientFormModal } from "@/features/patients/components/PatientFormModal";
import { useCan, useLocale } from "@/hooks";
import { SearchableCombobox } from "@/components/common/SearchableCombobox";
import { PlusIcon, UserIcon } from "@/icons";

export interface PatientSelectProps {
  value: string;
  onChange: (patientId: string) => void;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  id?: string;
  initialPatientName?: string;
  /** Shows a "+" button that registers a patient and selects them. */
  allowCreate?: boolean;
}

export const PatientSelect: React.FC<PatientSelectProps> = ({
  value,
  onChange,
  required = false,
  disabled = false,
  placeholder,
  className = "",
  id,
  initialPatientName,
  allowCreate = false,
}) => {
  const { t } = useLocale();
  const canCreate = useCan("patient:create");
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const [patients, setPatients] = useState<Patient[]>([]);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    if (!value) {
      setSelectedPatient(null);
      return;
    }

    if (selectedPatient && selectedPatient.id === value) {
      return;
    }

    const found = patients.find((p) => p.id === value);
    if (found) {
      setSelectedPatient(found);
      return;
    }

    let isCancelled = false;
    patientsApi
      .getPatient(value)
      .then((data) => {
        if (!isCancelled && data) {
          setSelectedPatient(data);
        }
      })
      .catch(() => {});

    return () => {
      isCancelled = true;
    };
  }, [value, patients, selectedPatient]);

  useEffect(() => {
    if (!isOpen) return;

    const isQueryFromSelection = !!(selectedPatient && searchQuery === selectedPatient.full_name);
    const searchTerm = isQueryFromSelection ? "" : searchQuery.trim();

    setIsLoading(true);

    const delay = searchTerm ? 350 : 0;
    let isCancelled = false;

    const timer = setTimeout(() => {
      patientsApi
        .getPatients({
          search: searchTerm || undefined,
          per_page: 15,
        })
        .then((res) => {
          if (!isCancelled) {
            const items = res?.items || [];
            if (selectedPatient && !searchTerm && !items.some((p) => p.id === selectedPatient.id)) {
              setPatients([selectedPatient, ...items]);
            } else {
              setPatients(items);
            }
          }
        })
        .catch(() => {
          if (!isCancelled) {
            setPatients([]);
          }
        })
        .finally(() => {
          if (!isCancelled) {
            setIsLoading(false);
          }
        });
    }, delay);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, isOpen, selectedPatient]);

  const handleQueryChange = useCallback((query: string) => {
    setSearchQuery(query);
  }, []);

  const handleChange = useCallback(
    (patientId: string, patient: Patient | null) => {
      setSelectedPatient(patient);
      onChange(patientId);
    },
    [onChange]
  );

  const showCreate = allowCreate && canCreate;

  return (
    <div className={["flex items-start gap-2", className].filter(Boolean).join(" ")}>
      <SearchableCombobox<Patient>
        id={id}
        className="min-w-0 flex-1"
        value={value}
        onChange={handleChange}
        options={patients}
        getOptionValue={(patient) => patient.id}
        getOptionLabel={(patient) => patient.full_name}
        getOptionSearchText={(patient) => `${patient.full_name} ${patient.phone || ""}`}
        selectedDisplayLabel={
          selectedPatient?.full_name ?? (initialPatientName && value ? initialPatientName : undefined)
        }
        isLoading={isLoading}
        disabled={disabled}
        required={required}
        filterLocally={false}
        onOpenChange={setIsOpen}
        onQueryChange={handleQueryChange}
        ariaLabel={t("appointments.patient", "Patient")}
        placeholder={placeholder || t("appointments.patientPlaceholder", "Search or select patient...")}
        emptyMessage={t("appointments.noPatientsFound", "No patients found")}
        emptySearchHint={t("common.tryDifferentSearch", "Try searching with a different name or phone")}
        loadingMessage={t("appointments.loadingPatients", "Loading patients...")}
        leadingIcon={<UserIcon className="w-4 h-4 fill-current" />}
        renderOption={(patient, { selected }) => (
          <div className="flex items-center gap-2.5 truncate min-w-0">
            <div
              className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                selected
                  ? "bg-brand-100 text-brand-600 dark:bg-brand-900/60 dark:text-brand-300"
                  : "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400"
              }`}
            >
              <UserIcon className="w-5 h-5 fill-current" />
            </div>
            <div className="flex flex-col min-w-0 truncate">
              <span className="truncate">{patient.full_name}</span>
              {patient.phone && (
                <span className="text-xs text-gray-400 dark:text-gray-500 truncate">{patient.phone}</span>
              )}
            </div>
          </div>
        )}
      />
      {showCreate && (
        <button
          type="button"
          aria-label={t("patients.addNew", "Add new patient")}
          title={t("patients.addNew", "Add new patient")}
          disabled={disabled}
          onClick={() => setIsCreateOpen(true)}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white text-brand-600 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-800 dark:bg-gray-900 dark:text-brand-400 dark:hover:bg-gray-800"
        >
          <PlusIcon className="h-4 w-4 fill-current" />
        </button>
      )}
      {showCreate && (
        <PatientFormModal
          isOpen={isCreateOpen}
          onClose={() => setIsCreateOpen(false)}
          onSuccess={(patient) => {
            setSelectedPatient(patient);
            onChange(patient.id);
            setIsCreateOpen(false);
          }}
        />
      )}
    </div>
  );
};
