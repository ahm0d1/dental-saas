"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ErrorState } from "@/components/common/ErrorState";
import { TableSkeleton } from "@/components/common/LoadingSkeleton";
import ToothSpinner from "@/components/common/ToothSpinner";
import { TreatmentTemplateEditor } from "@/features/treatments/components/TreatmentTemplateEditor";
import { useLocale } from "@/hooks";
import { ApiError } from "@/lib/api";
import { TreatmentTemplate } from "@/types";
import { treatmentTemplatesApi } from "@/features/treatments/api/treatmentsApi";

function EditTreatmentTemplatePageContent() {
  const router = useRouter();
  const params = useParams();
  const templateId = typeof params.id === "string" ? params.id : "";
  const { t } = useLocale();

  const [template, setTemplate] = useState<TreatmentTemplate | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorState, setErrorState] = useState<{ message: string; statusCode?: number } | null>(null);

  const fetchTemplate = useCallback(async () => {
    if (!templateId) return;
    setIsLoading(true);
    setErrorState(null);
    try {
      const data = await treatmentTemplatesApi.getTemplate(templateId);
      setTemplate(data);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorState({ message: err.message, statusCode: err.status });
      } else {
        setErrorState({
          message: t("treatments.loadFailed", "Failed to load treatment templates"),
        });
      }
      setTemplate(null);
    } finally {
      setIsLoading(false);
    }
  }, [templateId, t]);

  useEffect(() => {
    void fetchTemplate();
  }, [fetchTemplate]);

  if (!templateId) {
    return (
      <ErrorState
        message={t("treatments.loadFailed", "Failed to load treatment templates")}
        onRetry={() => router.push("/treatments")}
      />
    );
  }

  if (isLoading) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <ToothSpinner size={32} />
      </div>
    );
  }

  if (errorState || !template) {
    return (
      <ErrorState
        message={errorState?.message ?? t("treatments.loadFailed", "Failed to load treatment templates")}
        statusCode={errorState?.statusCode}
        onRetry={fetchTemplate}
      />
    );
  }

  return (
    <TreatmentTemplateEditor
      template={template}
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
              {t("services.editTitle", "Edit Service")}
            </span>
          </div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            {t("services.editTitle", "Edit Service")}
          </h1>
          <p className="mt-0.5 text-sm text-gray-500 dark:text-gray-400">
            {t("services.subtitle", "Define visit and clinical services with duration and default pricing.")}
          </p>
        </>
      }
    />
  );
}

export default function EditTreatmentTemplatePage() {
  return (
    <Suspense fallback={<TableSkeleton rows={8} columns={6} />}>
      <EditTreatmentTemplatePageContent />
    </Suspense>
  );
}
