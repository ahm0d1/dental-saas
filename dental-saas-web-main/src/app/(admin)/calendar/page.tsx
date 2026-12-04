"use client";

import React, { Suspense } from "react";
import { CalendarView } from "@/features/appointments/components/CalendarView";
import { TableSkeleton } from "@/components/common/LoadingSkeleton";

export default function CalendarPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6">
          <TableSkeleton rows={8} columns={6} />
        </div>
      }
    >
      <CalendarView initialTab="weekly" />
    </Suspense>
  );
}
