"use client";

import React, { useCallback, useMemo, useState } from "react";
import { InvoiceDetailModal } from "@/features/invoices/components/InvoiceDetailModal";
import {
  ClinicalServiceQuickPick,
  type CreatedToothRow,
} from "@/features/treatments/components/ClinicalServiceQuickPick";
import { TreatmentToothInlineRow } from "@/features/treatments/components/TreatmentToothInlineRow";
import { currentWholeMouthTreatments } from "@/features/treatments/utils/wholeMouthTreatments";
import { useLocale, useRole } from "@/hooks";
import { canCreatePatientTreatment } from "@/lib/treatmentUiRbac";
import type { OdontogramToothData, OdontogramToothTreatment, PatientTreatment, ToothNote } from "@/types";
import { OdontogramChart } from "./OdontogramChart";
import { ToothDetailTimeline } from "./ToothDetailTimeline";
import { TreatmentHistoryTable } from "./TreatmentHistoryTable";
import { WholeMouthTreatmentsPanel } from "./WholeMouthTreatmentsPanel";
import { formatChartToothLabel, getListedToothNumber, getToothLocationName } from "../utils/toothNames";
import { groupNotesByToothRow } from "../utils/groupNotesByToothRow";

interface MedicalRecordPanelProps {
  patientId: string;
  teethByNumber: Record<string, OdontogramToothData>;
  isLoading?: boolean;
  appointmentId?: string | null;
  patientTreatments?: PatientTreatment[];
  toothNotes?: ToothNote[];
  onRefresh?: () => void | Promise<void>;
  chartMaxWidthPx?: number;
  /** Undefined while the patient record is still loading. Null means the age is unknown. */
  patientAge?: number | null;
}

export const MedicalRecordPanel: React.FC<MedicalRecordPanelProps> = ({
  patientId,
  teethByNumber,
  isLoading = false,
  appointmentId,
  patientTreatments = [],
  toothNotes = [],
  onRefresh,
  chartMaxWidthPx = 360,
  patientAge,
}) => {
  const { t, locale } = useLocale();
  const { role } = useRole();
  const [recording, setRecording] = useState(false);
  const [selectedToothNumber, setSelectedToothNumber] = useState<string | null>(null);
  const [recordingTeeth, setRecordingTeeth] = useState<string[]>([]);
  const [wholeMouthMode, setWholeMouthMode] = useState(false);
  const [invoiceModalId, setInvoiceModalId] = useState<string | null>(null);
  /** Tooth rows added during the current record session, shown with Start and notes per tooth. */
  const [justAdded, setJustAdded] = useState<CreatedToothRow[]>([]);
  const canAddWholeMouth = canCreatePatientTreatment(role);

  const openInvoiceInPlace = useCallback((invoiceId: string) => {
    setInvoiceModalId(invoiceId);
  }, []);

  const selectedToothData = selectedToothNumber
    ? (teethByNumber[String(selectedToothNumber)] ?? null)
    : null;

  const closePopover = () => setRecordingTeeth([]);

  const toggleRecordingTooth = (number: string) => {
    if (!recordingTeeth.includes(number)) {
      setSelectedToothNumber(number);
      setRecordingTeeth([...recordingTeeth, number]);
      return;
    }
    const remaining = recordingTeeth.filter((tooth) => tooth !== number);
    setRecordingTeeth(remaining);
    if (selectedToothNumber === number) {
      setSelectedToothNumber(remaining.length > 0 ? remaining[remaining.length - 1] : null);
    }
  };

  const addJustAdded = useCallback((rows: CreatedToothRow[]) => {
    setJustAdded((current) => {
      const known = new Set(current.map((row) => row.toothRowId));
      return [...current, ...rows.filter((row) => !known.has(row.toothRowId))];
    });
  }, []);

  const notesByRow = useMemo(() => groupNotesByToothRow(toothNotes), [toothNotes]);

  const justAddedByTooth = useMemo(() => {
    const groups: { toothNumber: string; rows: OdontogramToothTreatment[] }[] = [];
    const rowIds = new Set(justAdded.map((row) => row.toothRowId));
    for (const { toothNumber } of justAdded) {
      if (groups.some((group) => group.toothNumber === toothNumber)) continue;
      const rows = (teethByNumber[toothNumber]?.treatments ?? []).filter((row) =>
        rowIds.has(row.tooth_row_id)
      );
      if (rows.length > 0) groups.push({ toothNumber, rows });
    }
    return groups;
  }, [justAdded, teethByNumber]);

  const showJustAdded = recording && justAddedByTooth.length > 0;

  const wholeMouthServices = useMemo(
    () => currentWholeMouthTreatments(patientTreatments),
    [patientTreatments]
  );

  const showWholeMouthPanel =
    wholeMouthMode || (!recording && !selectedToothNumber && wholeMouthServices.length > 0);

  const hintText = wholeMouthMode
    ? t(
        "odontogram.wholeMouthModeHint",
        "Add a service below, or use Start / Done on each row to update status."
      )
    : recording
      ? t(
          "odontogram.recordTreatmentHint",
          "Click teeth to select them, then choose one or more services. Each service is recorded on every selected tooth."
        )
      : t(
          "odontogram.noToothSelectedHintDerived",
          "Click a tooth to review its treatments. Use Record treatment, then click a tooth to add services."
        );

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-gray-600 dark:text-gray-300">{hintText}</p>
        <div className="flex shrink-0 flex-wrap gap-2">
          {canAddWholeMouth && (
            <button
              type="button"
              data-testid="whole-mouth-service-toggle"
              aria-pressed={wholeMouthMode}
              onClick={() => {
                setWholeMouthMode((open) => {
                  const next = !open;
                  if (next) {
                    setRecording(false);
                    closePopover();
                    setJustAdded([]);
                  }
                  return next;
                });
              }}
              className={
                wholeMouthMode
                  ? "inline-flex items-center justify-center rounded-lg border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 shadow-2xs hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800"
                  : "inline-flex items-center justify-center rounded-lg border border-brand-200 bg-white px-4 py-2.5 text-sm font-medium text-brand-700 shadow-2xs hover:bg-brand-50 dark:border-brand-800 dark:bg-gray-900 dark:text-brand-200 dark:hover:bg-gray-800"
              }
            >
              {wholeMouthMode
                ? t("odontogram.doneWholeMouth", "Done")
                : t("odontogram.wholeMouthServiceButton", "Whole-mouth service")}
            </button>
          )}
          <button
            type="button"
            data-testid="record-treatment-toggle"
            aria-pressed={recording}
            onClick={() => {
              setJustAdded([]);
              if (recording) {
                setRecording(false);
                closePopover();
              } else {
                setRecording(true);
                setWholeMouthMode(false);
                closePopover();
              }
            }}
            className={
              recording
                ? "inline-flex shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 shadow-2xs hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800"
                : "inline-flex shrink-0 items-center justify-center rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-medium text-white shadow-theme-xs hover:bg-brand-600"
            }
          >
            {recording
              ? t("odontogram.doneRecording", "Done")
              : t("odontogram.recordTreatment", "Record treatment")}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div
          className={`mx-auto w-full min-w-0 max-w-sm lg:col-span-5 lg:mx-0 lg:max-w-none ${
            recording ? "rounded-[10px] ring-2 ring-brand-400 ring-offset-2 ring-offset-gray-50 dark:ring-offset-gray-950" : ""
          }`}
        >
          <OdontogramChart
            teethByNumber={teethByNumber}
            selectedToothNumber={recording ? null : selectedToothNumber}
            selectedToothNumbers={recording ? recordingTeeth : undefined}
            onSelectTooth={(number) => {
              if (recording) {
                toggleRecordingTooth(number);
                return;
              }
              setSelectedToothNumber(number);
            }}
            recordMode={recording}
            isLoading={isLoading}
            chartMaxWidthPx={chartMaxWidthPx}
            patientAge={patientAge}
          />
        </div>

        <div
          className={`min-w-0 self-start space-y-4 lg:col-span-7 lg:sticky lg:top-24 ${
            wholeMouthMode
              ? "rounded-[10px] ring-2 ring-brand-400 ring-offset-2 ring-offset-gray-50 dark:ring-offset-gray-950"
              : ""
          }`}
        >
          {recording && recordingTeeth.length > 0 && (
            <div
              data-testid="tooth-service-popover"
              className="rounded-xl border border-brand-200 bg-white p-3 shadow-theme-xs dark:border-brand-900 dark:bg-gray-900"
            >
              <div className="mb-3 flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-gray-900 dark:text-white">
                    {recordingTeeth.length === 1
                      ? t("odontogram.assignServiceTitle", "Service for tooth {tooth}").replace(
                          "{tooth}",
                          getListedToothNumber(recordingTeeth[0])
                        )
                      : t("odontogram.assignServicesTitle", "Services for {count} teeth").replace(
                          "{count}",
                          String(recordingTeeth.length)
                        )}
                  </h4>
                  {recordingTeeth.length > 1 && (
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {t(
                        "odontogram.sameServicesOnTeeth",
                        "Each service is saved once and applied to every selected tooth, at the price you set."
                      )}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={closePopover}
                  className="rounded-md px-1.5 py-0.5 text-xs font-medium text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
                >
                  {t("common.close", "Close")}
                </button>
              </div>
              <div className="mb-3 flex flex-wrap gap-1.5" data-testid="selected-recording-teeth">
                {recordingTeeth.map((number) => {
                  const label = formatChartToothLabel(number);
                  return (
                    <button
                      key={number}
                      type="button"
                      onClick={() => toggleRecordingTooth(number)}
                      aria-label={t("odontogram.removeSelectedTooth", "Remove tooth {tooth}").replace(
                        "{tooth}",
                        label
                      )}
                      className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-800 hover:bg-brand-100 dark:border-brand-800 dark:bg-brand-950/40 dark:text-brand-100 dark:hover:bg-brand-950"
                    >
                      <span dir="ltr">{label}</span>
                      <span aria-hidden>×</span>
                    </button>
                  );
                })}
              </div>
              <ClinicalServiceQuickPick
                multiple
                allowToothNotes
                patientId={patientId}
                toothNumbers={recordingTeeth}
                appointmentId={appointmentId}
                patientTreatments={patientTreatments}
                onRowsCreated={addJustAdded}
              />
            </div>
          )}
          <div className="max-h-[calc(100vh-6rem)] overflow-y-auto custom-scrollbar">
            {showWholeMouthPanel ? (
              <WholeMouthTreatmentsPanel
                patientId={patientId}
                appointmentId={appointmentId}
                patientTreatments={patientTreatments}
                showPicker={wholeMouthMode && canAddWholeMouth}
                onRefresh={onRefresh}
                onOpenInvoice={openInvoiceInPlace}
              />
            ) : showJustAdded ? (
              <div
                data-testid="just-added-teeth"
                className="rounded-[10px] border border-gray-200 bg-white p-4 shadow-theme-xs dark:border-gray-800 dark:bg-gray-900"
              >
                <h4 className="text-sm font-bold text-gray-900 dark:text-white">
                  {t("odontogram.justAddedTitle", "Just added")}
                </h4>
                <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                  {t("odontogram.justAddedHint", "Start each tooth or add its notes here.")}
                </p>
                <div className="mt-3 space-y-4">
                  {justAddedByTooth.map((group) => (
                    <section key={group.toothNumber} data-testid={`just-added-tooth-${group.toothNumber}`}>
                      <h5 className="mb-1.5 text-xs font-semibold text-gray-600 dark:text-gray-300">
                        <span dir="ltr" title={getToothLocationName(group.toothNumber, "en")}>{formatChartToothLabel(group.toothNumber)}</span>
                      </h5>
                      <ul className="space-y-1.5">
                        {group.rows.map((row) => (
                          <TreatmentToothInlineRow
                            key={row.tooth_row_id}
                            patientId={patientId}
                            treatmentId={row.id}
                            toothNumber={group.toothNumber}
                            toothRowId={row.tooth_row_id}
                            serviceLabel={
                              (locale === "ar"
                                ? row.service_name_ar || row.service_name_en
                                : row.service_name_en || row.service_name_ar) || "—"
                            }
                            status={row.status}
                            price={Number.parseFloat(row.price)}
                            dentistName={row.dentist_name}
                            completedAt={row.completed_at}
                            invoiceId={
                              row.invoice_id ??
                              patientTreatments.find((item) => item.id === row.id)?.invoice_id ??
                              null
                            }
                            invoiceStatus={row.invoice_status}
                            showMeta
                            showNotes
                            notes={notesByRow.get(row.tooth_row_id) ?? []}
                            onOpenInvoice={openInvoiceInPlace}
                            onUpdated={onRefresh}
                          />
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              </div>
            ) : (
              <ToothDetailTimeline
                patientId={patientId}
                toothNumber={selectedToothNumber}
                toothData={selectedToothData}
                patientTreatments={patientTreatments}
                toothNotes={toothNotes}
                onRefresh={onRefresh}
                onOpenInvoice={openInvoiceInPlace}
              />
            )}
          </div>
        </div>
      </div>

      <TreatmentHistoryTable
        teethByNumber={teethByNumber}
        patientTreatments={patientTreatments}
        isLoading={isLoading}
        selectedToothNumber={selectedToothNumber}
        onSelectTooth={(number) => setSelectedToothNumber(number)}
        onOpenInvoice={openInvoiceInPlace}
      />

      <InvoiceDetailModal
        isOpen={!!invoiceModalId}
        onClose={() => setInvoiceModalId(null)}
        invoiceId={invoiceModalId}
        onChanged={onRefresh}
      />
    </div>
  );
}
