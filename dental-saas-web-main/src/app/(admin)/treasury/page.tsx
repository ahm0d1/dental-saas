"use client";

import React, { Suspense } from "react";
import { TableSkeleton } from "@/components/common/LoadingSkeleton";
import { TreasuryView } from "@/features/treasury/components/TreasuryView";

export default function TreasuryPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6">
          <TableSkeleton rows={8} columns={4} />
        </div>
      }
    >
      <TreasuryView />
    </Suspense>
  );
}
