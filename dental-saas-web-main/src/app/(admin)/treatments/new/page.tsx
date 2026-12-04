"use client";

import React, { Suspense } from "react";
import { useRouter } from "next/navigation";
import { TableSkeleton } from "@/components/common/LoadingSkeleton";
import { TreatmentTemplateEditor } from "@/features/treatments/components/TreatmentTemplateEditor";
import { useLocale } from "@/hooks";

function NewTreatmentTemplatePageContent() {
  const router = useRouter();
  const { t } = useLocale();

  return (
    <TreatmentTemplateEditor
      template={null}
      onCancel={() => router.push("/treatments")}
      onSaved={() => router.push("/treatments")}
      header={
        <>
          <div className="mb-1 flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
            <button
              type="button"
              onClick={() => router.push("/treatments")}
              className="transition-colors hover:text-brand-500"
            >
              {t("nav.treatments", "Services")}
            </button>
            <span>/</span>
            <span className="text-gray-700 dark:text-gray-200">
              {t("services.createTitle", "Add Service")}
            </span>
          </div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            {t("services.createTitle", "Add Service")}
          </h1>
          <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
            {t("services.subtitle", "Define visit and clinical services with duration and default pricing.")}
          </p>
        </>
      }
    />
  );
}

export default function NewTreatmentTemplatePage() {
  return (
    <Suspense fallback={<TableSkeleton rows={8} columns={6} />}>
      <NewTreatmentTemplatePageContent />
    </Suspense>
  );
}
