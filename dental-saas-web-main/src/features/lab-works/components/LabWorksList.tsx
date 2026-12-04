"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { DataTable, Column } from "@/components/common/DataTable";
import { DateFilter } from "@/components/common/DateFilter";
import { ErrorState } from "@/components/common/ErrorState";
import Badge from "@/components/ui/badge/Badge";
import { Modal } from "@/components/ui/modal";
import { NavTabs } from "@/components/common/NavTabs";
import { useCan, useLocale, useTableFilters, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { Lab, LabWork, PaginationMeta } from "@/types";
import { PlusIcon } from "@/icons";
import { SelectMenu } from "@/components/form/SelectMenu";
import { labsApi } from "@/features/lab-works/api/labsApi";
import { labWorksApi } from "@/features/lab-works/api/labWorksApi";
import { LabWorkFormModal } from "@/features/lab-works/components/LabWorkFormModal";
import { LabFormModal } from "@/features/lab-works/components/LabFormModal";
import { LabsTab } from "@/features/lab-works/components/LabsTab";
import { LabWorkTimingBadge } from "@/features/lab-works/components/LabWorkTimingBadge";
import { MarkReceivedModal } from "@/features/lab-works/components/MarkReceivedModal";
import { formatCalendarDate } from "@/features/lab-works/utils/labWorkDates";

type LabWorkFilters = {
  tab: "at_lab" | "received" | "all" | "labs";
  timing: "" | "overdue" | "due_today" | "due_this_week";
  lab_id: string;
  search: string;
  date_from: string;
  date_to: string;
  page: number;
  per_page: number;
};

const defaultFilters: LabWorkFilters = {
  tab: "at_lab",
  timing: "",
  lab_id: "",
  search: "",
  date_from: "",
  date_to: "",
  page: 1,
  per_page: 15,
};

const inputClass =
  "h-9 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 text-xs text-gray-900 focus:outline-hidden dark:border-gray-700 dark:bg-gray-800 dark:text-white";

export function LabWorksPageContent({
  patientId,
  patientName,
}: {
  patientId?: string;
  patientName?: string;
}) {
  const { t, locale } = useLocale();
  const { toast } = useToast();
  const canCreate = useCan("labWork:create");
  const canCreateLab = useCan("lab:create");
  const canEdit = useCan("labWork:edit");
  const canReceive = useCan("labWork:markReceived");
  const canCancel = useCan("labWork:cancel");
  const canViewLabs = useCan("lab:view");

  const urlFilters = useTableFilters<LabWorkFilters>(defaultFilters);
  const [localFilters, setLocalFilters] = useState<LabWorkFilters>(defaultFilters);
  const filters = patientId ? localFilters : urlFilters.filters;
  const setFilters = patientId
    ? (patch: Partial<LabWorkFilters>) =>
        setLocalFilters((current) => ({ ...current, ...patch, page: patch.page ?? 1 }))
    : urlFilters.setFilters;

  const [items, setItems] = useState<LabWork[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [labs, setLabs] = useState<Lab[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorState, setErrorState] = useState<{ message: string; statusCode?: number } | null>(null);
  const [formWork, setFormWork] = useState<LabWork | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [receiveWork, setReceiveWork] = useState<LabWork | null>(null);
  const [cancelWork, setCancelWork] = useState<LabWork | null>(null);
  const [isLabFormOpen, setIsLabFormOpen] = useState(false);
  const [labListVersion, setLabListVersion] = useState(0);

  useEffect(() => {
    if (!canViewLabs) return;
    labsApi.getLabs({ status: "active", per_page: 100 }).then((res) => setLabs(res.items)).catch(() => setLabs([]));
  }, [canViewLabs, labListVersion]);

  const fetchItems = useCallback(async () => {
    if (!patientId && filters.tab === "labs") {
      setItems([]);
      setMeta(null);
      setIsLoading(false);
      setErrorState(null);
      return;
    }
    setIsLoading(true);
    setErrorState(null);
    const params = {
      tab: filters.tab === "labs" ? "at_lab" : filters.tab,
      timing: filters.timing || undefined,
      lab_id: filters.lab_id || undefined,
      search: filters.search || undefined,
      date_from: filters.date_from || undefined,
      date_to: filters.date_to || undefined,
      page: filters.page,
      per_page: filters.per_page,
    };
    try {
      const result = patientId
        ? await labWorksApi.getPatientLabWorks(patientId, params)
        : await labWorksApi.getLabWorks(params);
      setItems(result.items);
      setMeta(result.meta);
    } catch (err) {
      if (err instanceof ApiError) setErrorState({ message: err.message, statusCode: err.status });
      else setErrorState({ message: t("labWorks.loadError", "Could not load lab works.") });
    } finally {
      setIsLoading(false);
    }
  }, [filters, patientId, t]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const runStatus = async (work: LabWork, status: LabWork["status"], receivedOn?: string) => {
    try {
      await labWorksApi.updateStatus(work.id, status, receivedOn);
      toast.success(
        status === "received"
          ? t("labWorks.receivedSuccess", "Marked as received.")
          : status === "at_lab"
            ? t("labWorks.undoSuccess", "Moved back to at the lab.")
            : t("labWorks.cancelSuccess", "Lab work cancelled.")
      );
      fetchItems();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("labWorks.saveError", "Could not save the lab work."));
      throw err;
    }
  };

  const columns: Column<LabWork>[] = [
    ...(!patientId
      ? [{
          header: t("labWorks.patient", "Patient"),
          cell: (item: LabWork) => (
            <Link href={`/patients/${item.patient_id}?tab=labWorks`} className="font-semibold text-gray-900 hover:text-brand-600 dark:text-white">
              {item.patient?.full_name || "—"}
            </Link>
          ),
        } satisfies Column<LabWork>]
      : []),
    {
      header: t("labWorks.lab", "Lab"),
      cell: (item) => <span className="text-gray-700 dark:text-gray-200">{item.lab?.name || "—"}</span>,
    },
    {
      header: t("labWorks.description", "Work"),
      cell: (item) => (
        <div>
          <div className="font-medium text-gray-900 dark:text-white">{item.description}</div>
          {item.notes && <div className="text-xs text-gray-500 dark:text-gray-400 line-clamp-2">{item.notes}</div>}
        </div>
      ),
    },
    {
      header: t("labWorks.sentOn", "Date sent"),
      cell: (item) => formatCalendarDate(item.sent_on, locale),
    },
    {
      header: t("labWorks.expectedOn", "Expected back"),
      cell: (item) => formatCalendarDate(item.expected_on, locale),
    },
    {
      header: t("labWorks.receivedOn", "Received"),
      cell: (item) => formatCalendarDate(item.received_on, locale),
    },
    {
      header: t("labWorks.status", "Status"),
      cell: (item) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge color={item.status === "received" ? "success" : item.status === "cancelled" ? "light" : "info"} size="sm">
            {t(`labWorks.statusLabel.${item.status}`, item.status)}
          </Badge>
          <LabWorkTimingBadge timing={item.timing} />
        </div>
      ),
    },
    {
      header: t("common.actions", "Actions"),
      className: "text-end",
      cell: (item) => (
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {canReceive && item.status === "at_lab" && (
            <button type="button" onClick={() => setReceiveWork(item)} className="px-2.5 py-1.5 text-xs font-semibold text-brand-700 bg-brand-50 rounded-lg hover:bg-brand-100 dark:bg-brand-950/40 dark:text-brand-300">
              {t("labWorks.markReceived", "Mark received")}
            </button>
          )}
          {canReceive && item.status === "received" && (
            <button type="button" onClick={() => runStatus(item, "at_lab")} className="px-2.5 py-1.5 text-xs font-semibold text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200">
              {t("labWorks.undoReceived", "Undo received")}
            </button>
          )}
          {canEdit && item.status !== "cancelled" && (
            <button
              type="button"
              onClick={() => {
                setFormWork(item);
                setIsFormOpen(true);
              }}
              className="px-2.5 py-1.5 text-xs font-semibold text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200"
            >
              {t("common.edit", "Edit")}
            </button>
          )}
          {canCancel && item.status === "at_lab" && (
            <button type="button" onClick={() => setCancelWork(item)} className="px-2.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 rounded-lg hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300">
              {t("labWorks.cancel", "Cancel")}
            </button>
          )}
        </div>
      ),
    },
  ];

  const emptyTitle =
    filters.tab === "received"
      ? t("labWorks.emptyReceived", "No received lab work yet.")
      : filters.tab === "all"
        ? t("labWorks.emptyAll", "No lab work recorded yet.")
        : t("labWorks.empty", "Nothing is at the lab right now.");

  return (
    <div className="space-y-6">
      {!patientId && (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">{t("labWorks.title", "Lab works")}</h1>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {t("labWorks.subtitle", "Cases currently at an external lab, and what has already come back.")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canCreateLab && (
              <button
                type="button"
                onClick={() => setIsLabFormOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-md hover:bg-gray-50 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-200"
              >
                <PlusIcon className="w-3 h-3 fill-current" />
                {t("labs.add", "Add lab")}
              </button>
            )}
            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  setFormWork(null);
                  setIsFormOpen(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-brand-500 rounded-md hover:bg-brand-600"
              >
                <PlusIcon className="w-3 h-3 fill-current" />
                {t("labWorks.add", "Send to lab")}
              </button>
            )}
          </div>
        </div>
      )}

      {patientId && canCreate && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => {
              setFormWork(null);
              setIsFormOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-brand-500 rounded-md hover:bg-brand-600"
          >
            <PlusIcon className="w-3 h-3 fill-current" />
            {t("labWorks.add", "Send to lab")}
          </button>
        </div>
      )}

      <NavTabs
        activeId={filters.tab === "labs" ? "labs" : filters.timing ? "at_lab" : filters.tab}
        onChange={(id) => setFilters({ tab: id as LabWorkFilters["tab"], timing: "" })}
        ariaLabel={t("labWorks.title", "Lab works")}
        tabs={[
          { id: "at_lab", label: t("labWorks.tabs.atLab", "At the lab") },
          { id: "received", label: t("labWorks.tabs.received", "Received") },
          { id: "all", label: t("labWorks.tabs.all", "All") },
          ...(!patientId && canViewLabs ? [{ id: "labs", label: t("labWorks.tabs.labs", "Labs") }] : []),
        ]}
      />

      {!patientId && filters.tab === "labs" ? (
        <LabsTab refreshKey={labListVersion} onChanged={() => setLabListVersion((version) => version + 1)} />
      ) : (
      <>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <SelectMenu
          aria-label={t("labWorks.lab", "Lab")}
          value={filters.lab_id}
          onChange={(next) => setFilters({ lab_id: next })}
          className="h-9 text-xs"
          options={[
            { value: "", label: t("labWorks.allLabs", "All labs") },
            ...labs.map((lab) => ({ value: lab.id, label: lab.name })),
          ]}
        />
        {!patientId && (
          <input
            className={inputClass}
            value={filters.search}
            placeholder={t("labWorks.searchPatient", "Search patient")}
            aria-label={t("labWorks.searchPatient", "Search patient")}
            onChange={(event) => setFilters({ search: event.target.value })}
          />
        )}
        <DateFilter id={patientId ? `lab-work-from-${patientId}` : "lab-work-from"} showLabel={false} label={t("common.dateFrom", "Date From")} value={filters.date_from} onChange={(value) => setFilters({ date_from: value })} />
        <DateFilter id={patientId ? `lab-work-to-${patientId}` : "lab-work-to"} showLabel={false} label={t("common.dateTo", "Date To")} value={filters.date_to} onChange={(value) => setFilters({ date_to: value })} />
      </div>
      <p className="text-xs text-gray-500 dark:text-gray-400">
        {t("labWorks.dateFilterHint", "Filters the expected date while viewing work at the lab, the received date on Received, and the sent date on All.")}
      </p>

      {errorState ? (
        <ErrorState message={errorState.message} statusCode={errorState.statusCode} onRetry={fetchItems} />
      ) : (
        <DataTable
          columns={columns}
          data={items}
          meta={meta}
          isLoading={isLoading}
          onPageChange={(page) => setFilters({ page })}
          emptyTitle={emptyTitle}
          emptyDescription={t(
            "labWorks.emptyDescription",
            "There are no items to display at this time."
          )}
          keyExtractor={(item) => item.id}
        />
      )}
      </>
      )}

      <LabWorkFormModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        work={formWork}
        lockedPatientId={patientId}
        lockedPatientName={patientName}
        onLabCreated={() => setLabListVersion((version) => version + 1)}
        onSuccess={() => {
          setLabListVersion((version) => version + 1);
          fetchItems();
        }}
      />
      {!patientId && (
        <LabFormModal
          isOpen={isLabFormOpen}
          onClose={() => setIsLabFormOpen(false)}
          onSuccess={() => setLabListVersion((version) => version + 1)}
        />
      )}
      <MarkReceivedModal
        isOpen={!!receiveWork}
        onClose={() => setReceiveWork(null)}
        onConfirm={async (receivedOn) => {
          if (receiveWork) await runStatus(receiveWork, "received", receivedOn);
        }}
      />
      <Modal isOpen={!!cancelWork} onClose={() => setCancelWork(null)} className="max-w-md p-6">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{t("labWorks.cancelTitle", "Cancel this lab work?")}</h3>
        <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">{t("labWorks.cancelBody", "It stays in the All list and cannot be edited.")}</p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={() => setCancelWork(null)} className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200">
            {t("labWorks.keep", "Keep")}
          </button>
          <button
            type="button"
            onClick={() => {
              if (cancelWork) void runStatus(cancelWork, "cancelled");
              setCancelWork(null);
            }}
            className="px-4 py-2.5 text-sm font-medium text-white bg-rose-600 rounded-md hover:bg-rose-700"
          >
            {t("labWorks.confirmCancel", "Cancel lab work")}
          </button>
        </div>
      </Modal>
    </div>
  );
}

export function PatientLabWorksTab({ patientId, patientName }: { patientId: string; patientName?: string }) {
  return <LabWorksPageContent patientId={patientId} patientName={patientName} />;
}
