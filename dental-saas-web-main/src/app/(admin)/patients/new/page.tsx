"use client";

import React, { Suspense } from "react";
import { TableSkeleton } from "@/components/common/LoadingSkeleton";
import { PatientForm } from "@/features/patients/components/PatientForm";

function NewPatientPageContent() {
  return <PatientForm />;
}

export default function NewPatientPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6">
          <TableSkeleton rows={6} columns={2} />
        </div>
      }
    >
      <NewPatientPageContent />
    </Suspense>
  );
}
