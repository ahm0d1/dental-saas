"use client";

import React, { useMemo, useState } from "react";
import { DataTable, Column } from "@/components/common/DataTable";
import Badge from "@/components/ui/badge/Badge";
import { displayTotalPrice } from "@/features/treatments/utils/treatmentFormUtils";
import { clinicalStatusOf } from "@/features/treatments/utils/toothTreatmentStatus";
import { useLocale } from "@/hooks";
import type {
  OdontogramToothData,
  PaginationMeta,
  PatientTreatment,
  PatientTreatmentStatus,
  TreatmentToothStatus,
} from "@/types";
import { formatChartToothLabel } from "../utils/toothNames";

const statusFilters = ["all", "in_progress", "planned", "done", "skipped"] as const;
type StatusFilter = (typeof statusFilters)[number];

export type TreatmentHistoryRow = {
  toothNumber: string;
  toothRowId: string;
  treatmentId: string;
  serviceNameAr: string | null;
  serviceNameEn: string | null;
  status: TreatmentToothStatus;
  price: number;
  dentistName: string | null;
  completedAt: string | null;
  updatedAt: string | null;
  invoiceId: string | null;
  wholeMouth?: boolean;
};

function latestActivityTime(row: Pick<TreatmentHistoryRow, "completedAt" | "updatedAt">): number {
  const raw = row.completedAt ?? row.updatedAt;
  if (!raw) return 0;
  const parsed = Date.parse(raw);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function statusBadgeColor(status: TreatmentToothStatus): "success" | "warning" | "info" | "error" | "light" {
  if (status === "done") return "success";
  if (status === "in_progress") return "warning";
  if (status === "skipped") return "error";
  if (status === "planned") return "info";
  return "light";
}

function clinicalToToothStatus(clinical: PatientTreatmentStatus): TreatmentToothStatus {
  if (clinical === "completed") return "done";
  if (clinical === "in_progress") return "in_progress";
  if (clinical === "cancelled" || clinical === "failed") return "skipped";
  return "planned";
}

function wholeMouthTreatmentRows(patientTreatments: PatientTreatment[]): TreatmentHistoryRow[] {
  return patientTreatments
    .filter((treatment) => {
      const scope = treatment.scope || treatment.template?.scope;
      return scope === "full_mouth";
    })
    .map((treatment) => ({
      toothNumber: "",
      toothRowId: `whole-mouth-${treatment.id}`,
      treatmentId: treatment.id,
      serviceNameAr: treatment.template?.name_ar ?? null,
      serviceNameEn: treatment.template?.name_en ?? treatment.diagnosis ?? null,
      status: clinicalToToothStatus(clinicalStatusOf(treatment)),
      price: displayTotalPrice(treatment),
      dentistName: treatment.dentist?.name ?? treatment.doctor?.name ?? null,
      completedAt: treatment.completed_at ?? null,
      updatedAt: treatment.updated_at ?? treatment.created_at ?? null,
      invoiceId: treatment.invoice_id ?? null,
      wholeMouth: true,
    }));
}

export function buildTreatmentHistoryRows(
  teethByNumber: Record<string, OdontogramToothData>,
  patientTreatments: PatientTreatment[] = []
): TreatmentHistoryRow[] {
  const rows: TreatmentHistoryRow[] = [];

  for (const [toothNumber, tooth] of Object.entries(teethByNumber)) {
    for (const row of tooth.treatments ?? []) {
      rows.push({
        toothNumber,
        toothRowId: row.tooth_row_id,
        treatmentId: row.id,
        serviceNameAr: row.service_name_ar,
        serviceNameEn: row.service_name_en,
        status: row.status,
        price: Number.parseFloat(row.price) || 0,
        dentistName: row.dentist_name ?? null,
        completedAt: row.completed_at ?? null,
        updatedAt: row.updated_at ?? null,
        invoiceId: row.invoice_id ?? null,
      });
    }
  }

  const represented = new Set(rows.map((row) => row.treatmentId));
  for (const row of wholeMouthTreatmentRows(patientTreatments)) {
    if (!represented.has(row.treatmentId)) rows.push(row);
  }

  return rows.sort((a, b) => {
    const aTime = latestActivityTime(a);
    const bTime = latestActivityTime(b);
    if (aTime !== bTime) return bTime - aTime;
    const aTooth = a.wholeMouth ? "" : a.toothNumber;
    const bTooth = b.wholeMouth ? "" : b.toothNumber;
    return aTooth.localeCompare(bTooth, undefined, { numeric: true });
  });
}

function invoiceIdForTreatment(
  treatmentId: string,
  fromRow: string | null | undefined,
  patientTreatments: PatientTreatment[]
): string | null {
  if (fromRow) return fromRow;
  return patientTreatments.find((item) => item.id === treatmentId)?.invoice_id ?? null;
}

interface TreatmentHistoryTableProps {
  teethByNumber: Record<string, OdontogramToothData>;
  patientTreatments?: PatientTreatment[];
  isLoading?: boolean;
  selectedToothNumber?: string | null;
  onSelectTooth?: (toothNumber: string) => void;
  onOpenInvoice?: (invoiceId: string) => void;
}

export const TreatmentHistoryTable: React.FC<TreatmentHistoryTableProps> = ({
  teethByNumber,
  patientTreatments = [],
  isLoading = false,
  selectedToothNumber,
  onSelectTooth,
  onOpenInvoice,
}) => {
  const { t, locale, formatCurrency, formatDate } = useLocale();
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(15);

  const allRows = useMemo(
    () => buildTreatmentHistoryRows(teethByNumber, patientTreatments),
    [teethByNumber, patientTreatments]
  );

  const counts = useMemo(() => {
    return allRows.reduce<Record<StatusFilter, number>>(
      (acc, row) => {
        acc.all += 1;
        if (row.status === "in_progress" || row.status === "planned" || row.status === "done" || row.status === "skipped") {
          acc[row.status] += 1;
        }
        return acc;
      },
      { all: 0, in_progress: 0, planned: 0, done: 0, skipped: 0 }
    );
  }, [allRows]);

  const filteredRows = useMemo(() => {
    if (filter === "all") return allRows;
    return allRows.filter((row) => row.status === filter);
  }, [allRows, filter]);

  const meta: PaginationMeta | null = useMemo(() => {
    const total = filteredRows.length;
    const lastPage = Math.max(1, Math.ceil(total / perPage));
    const safePage = Math.min(page, lastPage);
    return {
      current_page: safePage,
      last_page: lastPage,
      per_page: perPage,
      total,
      from: total === 0 ? 0 : (safePage - 1) * perPage + 1,
      to: Math.min(safePage * perPage, total),
    };
  }, [filteredRows.length, page, perPage]);

  const pageRows = useMemo(() => {
    const safePage = meta?.current_page ?? 1;
    const start = (safePage - 1) * perPage;
    return filteredRows.slice(start, start + perPage);
  }, [filteredRows, meta?.current_page, perPage]);

  const pickServiceName = (row: TreatmentHistoryRow) =>
    locale === "ar"
      ? row.serviceNameAr || row.serviceNameEn || "—"
      : row.serviceNameEn || row.serviceNameAr || "—";

  const filterLabel = (id: StatusFilter) => {
    if (id === "all") return t("odontogram.filterAll", "All");
    return t(`treatments.toothStatus.${id}`, id.replaceAll("_", " "));
  };

  const columns: Column<TreatmentHistoryRow>[] = [
    {
      header: t("odontogram.toothNumber", "Tooth FDI"),
      cell: (row) =>
        row.wholeMouth ? (
          <span className="text-sm font-medium text-gray-800 dark:text-gray-100">
            {t("treatments.wholeMouth", "Whole mouth")}
          </span>
        ) : (
          <span className="font-mono font-semibold text-gray-900 dark:text-white">
            {formatChartToothLabel(row.toothNumber)}
          </span>
        ),
    },
    {
      header: t("odontogram.treatment", "Treatment"),
      cell: (row) => (
        <span className="font-medium text-gray-900 dark:text-white" dir={locale === "ar" ? "rtl" : "ltr"}>
          {pickServiceName(row)}
        </span>
      ),
    },
    {
      header: t("common.status", "Status"),
      cell: (row) => (
        <Badge color={statusBadgeColor(row.status)} size="sm">
          {t(`treatments.toothStatus.${row.status}`, row.status.replaceAll("_", " "))}
        </Badge>
      ),
    },
    {
      header: t("treatments.price", "Price"),
      cell: (row) => (
        <span className="font-mono text-gray-800 dark:text-gray-200">{formatCurrency(row.price)}</span>
      ),
    },
    {
      header: t("odontogram.treatingDoctor", "Doctor"),
      cell: (row) => row.dentistName?.trim() || t("odontogram.noDoctorAssigned", "No doctor assigned"),
    },
    {
      header: t("odontogram.endedOn", "Ended"),
      cell: (row) =>
        row.completedAt ? formatDate(row.completedAt) : t("odontogram.notEndedYet", "Not finished yet"),
    },
    {
      header: t("patientProfile.invoice", "Invoice"),
      cell: (row) => {
        const invoiceId = invoiceIdForTreatment(row.treatmentId, row.invoiceId, patientTreatments);
        if (!invoiceId) return <span className="text-gray-400">—</span>;
        if (!onOpenInvoice) return <span className="text-gray-400">—</span>;
        return (
          <button
            type="button"
            className="inline-flex items-center rounded-lg border border-brand-100 bg-brand-50 px-2.5 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-100 dark:border-brand-900 dark:bg-brand-950/40 dark:text-brand-300"
            onClick={(e) => {
              e.stopPropagation();
              onOpenInvoice(invoiceId);
            }}
          >
            {t("patientProfile.invoice", "Invoice")}
          </button>
        );
      },
    },
  ];

  const quickFilters = (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
          {t("odontogram.treatmentHistoryTitle", "Treatment history")}
        </h3>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {t(
            "odontogram.treatmentHistorySubtitle",
            "All recorded tooth services across the chart. Click a row to focus that tooth."
          )}
        </p>
      </div>
      {allRows.length > 0 && (
        <div
          className="flex flex-wrap gap-1.5 sm:justify-end"
          role="tablist"
          aria-label={t("odontogram.treatmentHistoryTitle", "Treatment history")}
        >
          {statusFilters.map((id) => {
            const active = filter === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setFilter(id);
                  setPage(1);
                }}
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
    </div>
  );

  return (
    <div
      data-testid="treatment-history-table"
      className="rounded-[10px] border border-gray-200 bg-white p-4 shadow-theme-xs dark:border-gray-800 dark:bg-gray-900"
    >
      <DataTable
        columns={columns}
        data={pageRows}
        meta={filteredRows.length > 0 ? meta : null}
        isLoading={isLoading}
        toolbar={quickFilters}
        keyExtractor={(row) => row.toothRowId}
        onPageChange={setPage}
        onPerPageChange={(num) => {
          setPerPage(num);
          setPage(1);
        }}
        emptyTitle={
          allRows.length === 0
            ? t("odontogram.treatmentHistoryEmptyTitle", "No treatments recorded yet")
            : t("odontogram.noTreatmentsInFilter", "No treatments in this status.")
        }
        emptyDescription={
          allRows.length === 0
            ? t(
                "odontogram.treatmentHistoryEmptyDescription",
                "Use Record treatment on the chart to add services to teeth. They will appear here."
              )
            : undefined
        }
        isRowSelected={(row) =>
          !row.wholeMouth && !!selectedToothNumber && row.toothNumber === selectedToothNumber
        }
        onRowClick={
          onSelectTooth
            ? (row) => {
                if (row.wholeMouth) return;
                onSelectTooth(row.toothNumber);
              }
            : undefined
        }
      />
    </div>
  );
};
