"use client";

import React, { Suspense } from "react";
import { TableSkeleton } from "@/components/common/LoadingSkeleton";
import { LabWorksPageContent } from "@/features/lab-works/components/LabWorksList";

export default function LabWorksPage() {
  return (
    <Suspense fallback={<div className="p-6"><TableSkeleton rows={8} columns={6} /></div>}>
      <LabWorksPageContent />
    </Suspense>
  );
}
