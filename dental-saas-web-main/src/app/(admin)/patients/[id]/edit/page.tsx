"use client";

import React, { Suspense, use, useCallback, useEffect, useState } from "react";
import { ErrorState } from "@/components/common/ErrorState";
import { TableSkeleton } from "@/components/common/LoadingSkeleton";
import ToothSpinner from "@/components/common/ToothSpinner";
import { PatientForm } from "@/features/patients/components/PatientForm";
import { patientsApi } from "@/features/patients/api/patientsApi";
import { ApiError } from "@/lib/api";
import { Patient } from "@/types";
import { useLocale } from "@/hooks";

function EditPatientPageContent({ patientId }: { patientId: string }) {
  const { t } = useLocale();
  const [patient, setPatient] = useState<Patient | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorState, setErrorState] = useState<{ message: string; statusCode?: number } | null>(null);

  const loadPatient = useCallback(async () => {
    setIsLoading(true);
    setErrorState(null);
    try {
      const data = await patientsApi.getPatient(patientId);
      setPatient(data);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorState({ message: err.message, statusCode: err.status });
      } else {
        setErrorState({
          message: err instanceof Error ? err.message : t("patients.loadError", "Failed to load patient details"),
        });
      }
    } finally {
      setIsLoading(false);
    }
  }, [patientId, t]);

  useEffect(() => {
    void loadPatient();
  }, [loadPatient]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16 text-sm text-gray-500 dark:text-gray-400 gap-2">
        <ToothSpinner size={28} />
        <span>{t("common.loading", "Loading...")}</span>
      </div>
    );
  }

  if (errorState) {
    return <ErrorState message={errorState.message} statusCode={errorState.statusCode} onRetry={loadPatient} />;
  }

  if (!patient) return null;

  return <PatientForm patient={patient} />;
}

function EditPatientPageInner({ params }: { params: Promise<{ id: string }> }) {
  const { id: patientId } = use(params);
  return <EditPatientPageContent patientId={patientId} />;
}

export default function EditPatientPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense
      fallback={
        <div className="p-6">
          <TableSkeleton rows={6} columns={2} />
        </div>
      }
    >
      <EditPatientPageInner params={params} />
    </Suspense>
  );
}
