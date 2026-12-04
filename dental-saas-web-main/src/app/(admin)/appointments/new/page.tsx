"use client";

import React, { Suspense } from "react";
import { TableSkeleton } from "@/components/common/LoadingSkeleton";
import { AppointmentForm } from "@/features/appointments/components/AppointmentForm";

function NewAppointmentPageContent() {
  return <AppointmentForm />;
}

export default function NewAppointmentPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6">
          <TableSkeleton rows={6} columns={2} />
        </div>
      }
    >
      <NewAppointmentPageContent />
    </Suspense>
  );
}
