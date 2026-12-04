"use client";

import React, { useEffect, useMemo, useState } from "react";
import { OdontogramToothData, PatientTreatment, ToothNote, TreatmentToothStatus } from "@/types";
import { getListedToothNumber, getToothLocationName } from "../utils/toothNames";
import { groupNotesByToothRow } from "../utils/groupNotesByToothRow";
import { TreatmentToothInlineRow } from "@/features/treatments/components/TreatmentToothInlineRow";
import Badge from "@/components/ui/badge/Badge";
import { useLocale } from "@/hooks";

const statusFilters = ["all", "in_progress", "planned", "done"] as const;
type StatusFilter = (typeof statusFilters)[number];

const stateBadgeColor: Record<string, "success" | "warning" | "info" | "light"> = {
  none: "light",
  planned: "info",
  in_progress: "warning",
  done: "success",
};

export const ToothDetailTimeline: React.FC<{
  patientId: string;
  toothNumber: string | null;
  toothData?: OdontogramToothData | null;
  patientTreatments?: PatientTreatment[];
  toothNotes?: ToothNote[];
  onRefresh?: () => void | Promise<void>;
  onOpenInvoice?: (invoiceId: string) => void;
}> = ({
  patientId,
  toothNumber,
  toothData,
  patientTreatments = [],
  toothNotes = [],
  onRefresh,
  onOpenInvoice,
}) => {
  const { t, locale } = useLocale();
  const [filter, setFilter] = useState<StatusFilter>("all");

  useEffect(() => {
    setFilter("all");
  }, [toothNumber]);

  const apiTreatments = toothData?.treatments ?? [];

  const notesByRow = useMemo(() => groupNotesByToothRow(toothNotes), [toothNotes]);

  const invoiceIdForTreatment = (treatmentId: string, fromRow?: string | null) => {
    if (fromRow) return fromRow;
    return patientTreatments.find((item) => item.id === treatmentId)?.invoice_id ?? null;
  };

  const counts = useMemo(() => {
    return apiTreatments.reduce<Record<StatusFilter, number>>(
      (acc, row) => {
        acc.all += 1;
        if (row.status === "in_progress" || row.status === "planned" || row.status === "done") {
          acc[row.status] += 1;
        }
        return acc;
      },
      { all: 0, in_progress: 0, planned: 0, done: 0 }
    );
  }, [apiTreatments]);

  const visible = useMemo(() => {
    if (filter === "all") return apiTreatments;
    return apiTreatments.filter((row) => row.status === filter);
  }, [apiTreatments, filter]);

  if (!toothNumber) {
    return (
      <div className="rounded-[10px] border border-gray-200 bg-white p-6 text-center shadow-theme-xs dark:border-gray-800 dark:bg-gray-900">
        <h4 className="text-sm font-bold text-gray-800 dark:text-white">
          {t("odontogram.noToothSelected", "No tooth selected")}
        </h4>
        <p className="mx-auto mt-1.5 max-w-xs text-xs text-gray-500 dark:text-gray-400">
          {t(
            "odontogram.noToothSelectedHintDerived",
            "Click a tooth to review its treatments. Use Record treatment, then click a tooth to add services."
          )}
        </p>
      </div>
    );
  }

  const chartNumber = getListedToothNumber(toothNumber);
  const filterLabel = (id: StatusFilter) => {
    if (id === "all") return t("odontogram.filterAll", "All");
    return t(`treatments.toothStatus.${id}`, id.replaceAll("_", " "));
  };

  return (
    <div className="rounded-[10px] border border-gray-200 bg-white p-4 shadow-theme-xs dark:border-gray-800 dark:bg-gray-900">
      <div className="mb-4 flex items-start gap-3 border-b border-gray-100 pb-4 dark:border-gray-800">
        <div
          title={getToothLocationName(toothNumber, "en")}
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-brand-50 font-bold text-brand-700 dark:bg-brand-950 dark:text-brand-200 ${chartNumber.length > 1 ? "text-sm" : "text-lg"}`}
        >
          {chartNumber}
        </div>
        <div className="min-w-0">
          <h4 className="text-sm font-bold text-gray-900 dark:text-white">
            {t("odontogram.selectedTooth", "Selected Tooth")} <span dir="ltr">{chartNumber}</span>
          </h4>
          {toothData && (
            <div className="mt-2">
              <Badge color={stateBadgeColor[toothData.state] ?? "light"} size="sm">
                {t(`odontogram.states.${toothData.state}`, toothData.state)}
              </Badge>
            </div>
          )}
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h5 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            {t("odontogram.serverTreatments", "Treatments on this tooth")}
          </h5>
        </div>

        {apiTreatments.length > 0 && (
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={t("odontogram.serverTreatments", "Treatments on this tooth")}>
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
        )}

        {apiTreatments.length === 0 ? (
          <p className="text-sm text-gray-500">{t("odontogram.noToothTreatments", "No treatments recorded for this tooth yet.")}</p>
        ) : visible.length === 0 ? (
          <p className="text-sm text-gray-500">{t("odontogram.noTreatmentsInFilter", "No treatments in this status.")}</p>
        ) : (
          <ul className="space-y-1.5">
            {visible.map((row) => {
              const name =
                locale === "ar"
                  ? row.service_name_ar || row.service_name_en || "—"
                  : row.service_name_en || row.service_name_ar || "—";
              return (
                <TreatmentToothInlineRow
                  key={row.tooth_row_id}
                  patientId={patientId}
                  treatmentId={row.id}
                  toothNumber={toothNumber}
                  toothRowId={row.tooth_row_id}
                  serviceLabel={name}
                  status={row.status as TreatmentToothStatus}
                  price={Number.parseFloat(row.price)}
                  dentistName={row.dentist_name}
                  completedAt={row.completed_at}
                  invoiceId={invoiceIdForTreatment(row.id, row.invoice_id)}
                  invoiceStatus={row.invoice_status}
                  showMeta
                  showNotes
                  notes={notesByRow.get(row.tooth_row_id) ?? []}
                  onOpenInvoice={onOpenInvoice}
                  onUpdated={onRefresh}
                />
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
