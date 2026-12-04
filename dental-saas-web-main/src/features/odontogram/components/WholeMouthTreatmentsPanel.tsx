"use client";

import React, { useEffect, useMemo, useState } from "react";
import { WholeMouthServicePicker } from "@/features/treatments/components/WholeMouthServicePicker";
import { WholeMouthTreatmentInlineRow } from "@/features/treatments/components/WholeMouthTreatmentInlineRow";
import { pickLocalizedTreatmentName } from "@/features/treatments/utils/localizedTreatmentName";
import { clinicalStatusOf } from "@/features/treatments/utils/toothTreatmentStatus";
import { currentWholeMouthTreatments } from "@/features/treatments/utils/wholeMouthTreatments";
import { useLocale } from "@/hooks";
import type { PatientTreatment, PatientTreatmentStatus } from "@/types";

const statusFilters = ["all", "in_progress", "planned", "completed"] as const;
type StatusFilter = (typeof statusFilters)[number];

function matchesFilter(clinical: PatientTreatmentStatus, filter: StatusFilter): boolean {
  if (filter === "all") return true;
  if (filter === "in_progress") return clinical === "in_progress" || clinical === "on_hold";
  return clinical === filter;
}

export const WholeMouthTreatmentsPanel: React.FC<{
  patientId: string;
  appointmentId?: string | null;
  patientTreatments?: PatientTreatment[];
  showPicker?: boolean;
  onRefresh?: () => void | Promise<void>;
  onOpenInvoice?: (invoiceId: string) => void;
}> = ({
  patientId,
  appointmentId,
  patientTreatments = [],
  showPicker = false,
  onRefresh,
  onOpenInvoice,
}) => {
  const { t, locale } = useLocale();
  const [filter, setFilter] = useState<StatusFilter>("all");
  const services = useMemo(() => currentWholeMouthTreatments(patientTreatments), [patientTreatments]);

  useEffect(() => {
    setFilter("all");
  }, [showPicker]);

  const counts = useMemo(() => {
    return services.reduce<Record<StatusFilter, number>>(
      (acc, treatment) => {
        const clinical = clinicalStatusOf(treatment);
        acc.all += 1;
        if (clinical === "in_progress" || clinical === "on_hold") acc.in_progress += 1;
        if (clinical === "planned") acc.planned += 1;
        if (clinical === "completed") acc.completed += 1;
        return acc;
      },
      { all: 0, in_progress: 0, planned: 0, completed: 0 }
    );
  }, [services]);

  const visible = useMemo(
    () => services.filter((treatment) => matchesFilter(clinicalStatusOf(treatment), filter)),
    [filter, services]
  );

  const filterLabel = (id: StatusFilter) => {
    if (id === "all") return t("odontogram.filterAll", "All");
    if (id === "completed") return t("odontogram.clinicalStatus.completed", "Completed");
    if (id === "in_progress") return t("odontogram.clinicalStatus.in_progress", "In progress");
    return t("odontogram.clinicalStatus.planned", "Planned");
  };

  return (
    <div
      className="rounded-[10px] border border-gray-200 bg-white p-4 shadow-theme-xs dark:border-gray-800 dark:bg-gray-900"
      data-testid="whole-mouth-treatments-panel"
    >
      <div className="mb-4 flex items-start gap-3 border-b border-gray-100 pb-4 dark:border-gray-800">
        <div className="min-w-0">
          <h4 className="text-sm font-bold text-gray-900 dark:text-white">
            {t("odontogram.wholeMouthPanelTitle", "Whole-mouth services")}
          </h4>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {showPicker
              ? t(
                  "odontogram.wholeMouthModeHint",
                  "Add a service below, or use Start / Done on each row to update status."
                )
              : t(
                  "odontogram.wholeMouthPanelHint",
                  "Update status with Start or Done on each service — no need to scroll to the history table."
                )}
          </p>
        </div>
      </div>

      {showPicker && (
        <div className="mb-4">
          <WholeMouthServicePicker
            embedded
            patientId={patientId}
            appointmentId={appointmentId}
            onCreated={onRefresh}
          />
        </div>
      )}

      <div className="space-y-3">
        <h5 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
          {t("odontogram.wholeMouthServicesList", "Services on this patient")}
        </h5>

        {services.length === 0 ? (
          <p className="text-sm text-gray-500" data-testid="whole-mouth-panel-empty">
            {showPicker
              ? t(
                  "odontogram.wholeMouthPanelEmptyAdd",
                  "No whole-mouth services yet. Choose one above to add the first."
                )
              : t(
                  "odontogram.wholeMouthPanelEmptyBrowse",
                  "No whole-mouth services yet. Use Whole-mouth service to add one."
                )}
          </p>
        ) : (
          <>
            <div
              className="flex flex-wrap gap-1.5"
              role="tablist"
              aria-label={t("odontogram.wholeMouthServicesList", "Services on this patient")}
            >
              {statusFilters.map((id) => {
                const active = filter === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(id)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      active
                        ? "bg-brand-500 text-white"
                        : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
                    }`}
                  >
                    {filterLabel(id)}
                    <span className={`ms-1 ${active ? "text-white/80" : "text-gray-400"}`}>{counts[id]}</span>
                  </button>
                );
              })}
            </div>

            {visible.length === 0 ? (
              <p className="text-sm text-gray-500">{t("odontogram.noTreatmentsInFilter", "No treatments in this status.")}</p>
            ) : (
              <ul className="space-y-1.5" data-testid="whole-mouth-status-list">
                {visible.map((treatment) => {
                  const name = treatment.template
                    ? pickLocalizedTreatmentName(treatment.template, locale)
                    : treatment.diagnosis?.trim() || "—";
                  return (
                    <WholeMouthTreatmentInlineRow
                      key={treatment.id}
                      patientId={patientId}
                      treatment={treatment}
                      serviceLabel={name}
                      onOpenInvoice={onOpenInvoice}
                      onUpdated={onRefresh}
                    />
                  );
                })}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  );
};
