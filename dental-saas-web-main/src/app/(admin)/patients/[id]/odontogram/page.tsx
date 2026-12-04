"use client";

import React, { use, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ErrorState } from "@/components/common/ErrorState";
import { useGoBack, useLocale } from "@/hooks";
import { ApiError } from "@/lib/api";
import { queryKeys } from "@/lib/query/queryKeys";
import { Patient } from "@/types";
import { patientsApi } from "@/features/patients/api/patientsApi";
import { patientBirthLabel } from "@/features/patients/utils/patientBirthLabel";
import { toothRecordsApi } from "@/features/odontogram/api/toothRecordsApi";
import { toothNotesApi } from "@/features/odontogram/api/toothNotesApi";
import { MedicalRecordPanel } from "@/features/odontogram/components/MedicalRecordPanel";
import { patientTreatmentsApi } from "@/features/treatments/api/treatmentsApi";
import { ChevronLeftIcon } from "@/icons";

export default function PatientOdontogramPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = use(params);
  const patientId = resolvedParams.id;

  const { t, formatDate } = useLocale();
  const goBack = useGoBack();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const appointmentId = searchParams.get("appointment");

  const [patient, setPatient] = useState<Patient | null>(null);
  const [errorState, setErrorState] = useState<{ message: string; statusCode?: number } | null>(null);
  const odontogramQuery = useQuery({
    queryKey: queryKeys.patients.odontogram(patientId),
    queryFn: () => toothRecordsApi.getOdontogram(patientId),
  });

  const toothNotesQuery = useQuery({
    queryKey: queryKeys.patients.toothNotes(patientId),
    queryFn: () => toothNotesApi.list(patientId),
  });

  const treatmentsQuery = useQuery({
    queryKey: queryKeys.patients.treatments(patientId),
    queryFn: async () => {
      const result = await patientTreatmentsApi.getPatientTreatments(patientId, { per_page: 100 });
      return result.items;
    },
  });

  const teethByNumber = odontogramQuery.data?.teeth ?? {};
  const patientTreatments = treatmentsQuery.data ?? [];

  const fetchPatient = useCallback(async () => {
    if (!patientId) return;
    setErrorState(null);
    try {
      const patientData = await patientsApi.getPatient(patientId);
      setPatient(patientData);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setErrorState({ message: err.message, statusCode: err.status });
      } else {
        setErrorState({
          message: err instanceof Error ? err.message : t("odontogram.loadFailed", "Failed to load patient odontogram"),
        });
      }
    }
  }, [patientId, t]);

  useEffect(() => {
    void fetchPatient();
  }, [fetchPatient]);

  const refreshOdontogramPanel = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.patients.odontogram(patientId) });
    await queryClient.invalidateQueries({ queryKey: queryKeys.patients.treatments(patientId) });
  }, [queryClient, patientId]);

  const isOdontogramLoading = odontogramQuery.isLoading && !odontogramQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <button
            onClick={goBack}
            className="rounded-xl border border-gray-200 bg-white p-2 text-gray-600 shadow-xs transition-colors hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400 dark:hover:bg-gray-800"
            title={t("common.back", "Back")}
          >
            <ChevronLeftIcon className="h-5 w-5 fill-current rtl:rotate-180" />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
              {patient
                ? `${patient.full_name} ${t("odontogram.titleSeparator", "—")} ${t("odontogram.title", "Odontogram")}`
                : t("odontogram.title", "Odontogram")}
            </h1>
            {patient && (
              <p className="text-sm text-gray-500 dark:text-gray-400">
                <span dir="ltr">{patient.phone}</span>
                {" | "}
                {patient.date_of_birth ? t("patientProfile.dob", "DOB") : t("patients.age", "Age")}:{" "}
                <span>
                  {patientBirthLabel(patient, formatDate, (years) =>
                    t("patients.ageYearsValue", "{years} years").replace("{years}", String(years)),
                  )}
                </span>
              </p>
            )}
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              {t("odontogram.subtitleDerived", "Tooth colors reflect treatment progress from the server.")}
            </p>
          </div>
        </div>
      </div>

      {errorState && (
        <ErrorState message={errorState.message} statusCode={errorState.statusCode} onRetry={fetchPatient} />
      )}

      {!errorState && (
        <MedicalRecordPanel
          patientId={patientId}
          teethByNumber={teethByNumber}
          isLoading={isOdontogramLoading}
          appointmentId={appointmentId}
          patientTreatments={patientTreatments}
          toothNotes={toothNotesQuery.data ?? []}
          onRefresh={refreshOdontogramPanel}
          chartMaxWidthPx={360}
          patientAge={patient ? (patient.age ?? null) : undefined}
        />
      )}
    </div>
  );
}
