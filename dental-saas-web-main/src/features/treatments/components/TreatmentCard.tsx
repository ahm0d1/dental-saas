"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import Badge from "@/components/ui/badge/Badge";
import {
  Doctor,
  PatientTreatment,
  PatientTreatmentStatus,
  TreatmentSession,
  TreatmentToothStatus,
} from "@/types";
import { patientTreatmentsApi, UpdateTreatmentToothPayload } from "@/features/treatments/api/treatmentsApi";
import { pickLocalizedTreatmentName } from "@/features/treatments/utils/localizedTreatmentName";
import { clinicalStatusOf } from "@/features/treatments/utils/toothTreatmentStatus";
import {
  displayTotalPrice,
  hasUnresolvedTeeth,
  statusOptionsForTreatment,
  treatmentTeethList,
} from "@/features/treatments/utils/treatmentFormUtils";
import { invalidateAfterTreatmentChange } from "@/features/treatments/utils/invalidateAfterTreatmentChange";
import { translateApiFieldErrors } from "@/features/treatments/utils/translateApiFieldErrors";
import { sessionDateTimeIso } from "@/features/treatments/utils/sessionDateTime";
import { formatChartToothLabel } from "@/features/odontogram/utils/toothNames";
import { parseWholeUnitAmount, toWholeUnitAmount, wholeUnitMoneyInputProps } from "@/lib/wholeUnitMoneyInput";
import { WholeMouthStatusActions } from "@/features/treatments/components/WholeMouthStatusActions";
import {
  canAddSession,
  canDeleteTreatment,
  canManageTreatmentStatus,
  canMarkTeeth,
  canReopenTooth,
} from "@/lib/treatmentUiRbac";
import { useLocale, usePermissions, useRole, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { ChevronDownIcon, PlusIcon } from "@/icons";
import Checkbox from "@/components/form/input/Checkbox";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { DateInput } from "@/components/form/DateInput";
import { SelectMenu } from "@/components/form/SelectMenu";

const ALL_CLINICAL_STATUSES: PatientTreatmentStatus[] = [
  "planned",
  "in_progress",
  "on_hold",
  "completed",
  "cancelled",
  "failed",
];

function statusColor(status: string): "success" | "warning" | "info" | "error" | "light" {
  if (status === "completed" || status === "done") return "success";
  if (status === "in_progress" || status === "on_hold") return "warning";
  if (status === "scheduled") return "info";
  if (status === "failed" || status === "cancelled" || status === "no_show" || status === "skipped") return "error";
  return "light";
}

function toothStatusLabelKey(status: TreatmentToothStatus): string {
  return `treatments.toothStatus.${status}`;
}

function apiErrorMessage(
  err: unknown,
  fallback: string,
  t?: (path: string, fallback?: string) => string,
): string {
  if (!(err instanceof ApiError)) {
    return fallback;
  }

  if (t) {
    const invoiceMessage = translateApiFieldErrors(err.errors, t)?.invoice?.[0];
    if (invoiceMessage) {
      return invoiceMessage;
    }
  }

  return err.message;
}

interface TreatmentCardProps {
  patientId: string;
  treatment: PatientTreatment;
  doctors?: Doctor[];
  defaultOpen?: boolean;
  onRefresh?: () => void | Promise<void>;
  showManagementActions?: boolean;
  onOpenInvoice?: (invoiceId: string) => void;
  extraMeta?: React.ReactNode;
}

export const TreatmentCard: React.FC<TreatmentCardProps> = ({
  patientId,
  treatment,
  doctors = [],
  defaultOpen = false,
  showManagementActions = false,
  onOpenInvoice,
  extraMeta,
}) => {
  const { t, formatCurrency, formatDateTime, locale } = useLocale();
  const { confirm, prompt, dialog: confirmDialog } = useConfirm();
  const { toast } = useToast();
  const { role } = useRole();
  const { canChangePrice: changePrice } = usePermissions();
  const queryClient = useQueryClient();

  const markTeeth = canMarkTeeth(role);
  const reopenTooth = canReopenTooth(role);
  const manageStatus = canManageTreatmentStatus(role);
  const deleteAllowed = canDeleteTreatment(role);
  const addSessionAllowed = canAddSession(role);

  const [open, setOpen] = useState(defaultOpen);
  const [addingSession, setAddingSession] = useState(false);
  const [sessionSaving, setSessionSaving] = useState(false);
  const [dentistId, setDentistId] = useState("");
  const [sessionDate, setSessionDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [sessionNotes, setSessionNotes] = useState("");
  const [sessionTeeth, setSessionTeeth] = useState<string[]>([]);
  const [markSessionCompleted, setMarkSessionCompleted] = useState(true);
  const [selectedTeeth, setSelectedTeeth] = useState<string[]>([]);
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({});
  const [unitPriceDraft, setUnitPriceDraft] = useState("");
  const [agreedPriceDraft, setAgreedPriceDraft] = useState("");
  const [teethBusy, setTeethBusy] = useState(false);

  useEffect(() => {
    setPriceDrafts({});
    setSelectedTeeth([]);
    setAgreedPriceDraft(String(toWholeUnitAmount(Number(treatment.agreed_price))));
  }, [treatment.id, treatment.updated_at, treatment.agreed_price]);

  const clinicalStatus = clinicalStatusOf(treatment);
  const scope = treatment.scope || treatment.template?.scope || "tooth";
  const teeth = treatmentTeethList(treatment);
  const totalPrice = displayTotalPrice(treatment);

  const localizedName = treatment.template
    ? pickLocalizedTreatmentName(treatment.template, locale)
    : treatment.diagnosis || t("odontogram.treatment", "Treatment");

  const sessions = useMemo(
    () =>
      [...(treatment.sessions || [])].sort(
        (a, b) =>
          new Date(a.session_date || a.created_at || 0).getTime() -
          new Date(b.session_date || b.created_at || 0).getTime()
      ),
    [treatment.sessions]
  );

  const canMutateClinical = clinicalStatus !== "cancelled" && clinicalStatus !== "failed";
  const statusOptions = statusOptionsForTreatment(treatment, ALL_CLINICAL_STATUSES);

  const refreshAfterMutation = async () => {
    await invalidateAfterTreatmentChange(queryClient, { patientId, treatmentId: treatment.id });
  };

  const patchTeeth = async (rows: UpdateTreatmentToothPayload[]) => {
    const priorDrafts = { ...priceDrafts };
    setTeethBusy(true);
    try {
      await patientTreatmentsApi.updateTeeth(treatment.id, rows);
      setPriceDrafts({});
      setSelectedTeeth([]);
      await refreshAfterMutation();
    } catch (err) {
      setPriceDrafts(priorDrafts);
      toast.error(apiErrorMessage(err, t("treatments.teethUpdateFailed", "Failed to update teeth"), t));
    } finally {
      setTeethBusy(false);
    }
  };

  const setToothStatus = (toothNumber: string, status: TreatmentToothStatus) => {
    void patchTeeth([{ tooth_number: toothNumber, status }]);
  };

  const markSelectedDone = () => {
    if (selectedTeeth.length === 0) return;
    void patchTeeth(selectedTeeth.map((tooth_number) => ({ tooth_number, status: "done" as const })));
  };

  const saveToothPrice = (toothNumber: string) => {
    const raw = priceDrafts[toothNumber];
    if (raw === undefined || raw === "") return;
    void patchTeeth([{ tooth_number: toothNumber, price: parseWholeUnitAmount(raw) }]);
  };

  const applyUnitToRemaining = () => {
    const unit = parseWholeUnitAmount(unitPriceDraft);
    if (!Number.isFinite(unit)) return;
    const rows = teeth
      .filter((tooth) => tooth.status !== "done")
      .map((tooth) => ({ tooth_number: tooth.tooth_number, price: toWholeUnitAmount(unit) }));
    if (rows.length === 0) return;
    void patchTeeth(rows);
    setUnitPriceDraft("");
  };

  const updateClinicalStatus = async (status: PatientTreatmentStatus) => {
    try {
      let cancellation_reason: string | undefined;
      if (status === "cancelled") {
        cancellation_reason =
          (await prompt({
            title: t("patientProfile.cancelTreatmentTitle", "Cancel this treatment?"),
            inputLabel: t("patientProfile.cancellationReason", "Cancellation reason"),
            confirmLabel: t("patientProfile.confirmCancellation", "Confirm cancellation"),
          })) || undefined;
        if (!cancellation_reason) return;
      }
      await patientTreatmentsApi.updateClinicalStatus(treatment.id, { clinical_status: status, cancellation_reason });
      toast.success(t("patientProfile.statusUpdated", "Treatment status updated"));
      await refreshAfterMutation();
    } catch (err) {
      toast.error(apiErrorMessage(err, t("patientProfile.updateFailed", "Failed to update treatment")));
    }
  };

  const deleteTreatment = async () => {
    const ok = await confirm({
      title: t("patientProfile.deleteConfirm", "Delete this treatment? This cannot be undone."),
      confirmLabel: t("common.delete", "Delete"),
    });
    if (!ok) return;
    try {
      await patientTreatmentsApi.deleteTreatment(treatment.id);
      toast.success(t("patientProfile.deleted", "Treatment deleted"));
      await refreshAfterMutation();
    } catch (err) {
      toast.error(apiErrorMessage(err, t("patientProfile.deleteFailed", "Failed to delete treatment")));
    }
  };

  const saveAgreedPrice = async () => {
    if (clinicalStatus === "completed") return;
    const next = parseWholeUnitAmount(agreedPriceDraft);
    if (next === toWholeUnitAmount(Number(treatment.agreed_price))) return;
    try {
      await patientTreatmentsApi.updateTreatment(treatment.id, { agreed_price: next });
      await refreshAfterMutation();
    } catch (err) {
      setAgreedPriceDraft(String(toWholeUnitAmount(Number(treatment.agreed_price))));
      toast.error(apiErrorMessage(err, t("patientProfile.updateFailed", "Failed to update treatment")));
    }
  };

  const resetSessionForm = () => {
    setAddingSession(false);
    setSessionNotes("");
    setSessionTeeth([]);
    setMarkSessionCompleted(true);
    setDentistId("");
  };

  const addSession = async () => {
    setSessionSaving(true);
    try {
      const sessionPayload: Parameters<typeof patientTreatmentsApi.createSession>[1] = {
        session_date: sessionDate ? sessionDateTimeIso(sessionDate) : null,
        status: markSessionCompleted ? "completed" : "scheduled",
        notes: sessionNotes.trim() || null,
        tooth_numbers: scope === "tooth" && sessionTeeth.length > 0 ? sessionTeeth : undefined,
      };
      if (dentistId.trim() !== "") {
        sessionPayload.dentist_id = dentistId;
      }
      await patientTreatmentsApi.createSession(treatment.id, sessionPayload);
      toast.success(t("odontogram.sessionSaved", "Session recorded"));
      resetSessionForm();
      await refreshAfterMutation();
    } catch (err) {
      toast.error(apiErrorMessage(err, t("odontogram.sessionFailed", "Failed to record session")));
    } finally {
      setSessionSaving(false);
    }
  };

  const toggleSessionTooth = (num: string) => {
    setSessionTeeth((current) =>
      current.includes(num) ? current.filter((n) => n !== num) : [...current, num]
    );
  };

  const toggleSelectTooth = (num: string) => {
    setSelectedTeeth((current) =>
      current.includes(num) ? current.filter((n) => n !== num) : [...current, num]
    );
  };

  const priceLocked = clinicalStatus === "completed";

  const onWholeMouthLifecycleSuccess = async () => {
    toast.success(t("patientProfile.statusUpdated", "Treatment status updated"));
    await refreshAfterMutation();
  };

  const nonToothLifecycleAction =
    scope !== "tooth" && canMutateClinical ? (
      <WholeMouthStatusActions
        patientId={patientId}
        treatmentId={treatment.id}
        clinicalStatus={clinicalStatus}
        onSuccess={onWholeMouthLifecycleSuccess}
      />
    ) : null;

  const nonToothUnitStatus = (): TreatmentToothStatus => {
    if (clinicalStatus === "completed") return "done";
    if (clinicalStatus === "in_progress") return "in_progress";
    return "planned";
  };

  return (
    <article className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
      {confirmDialog}
      <div className="flex items-start gap-2 px-3 py-3">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="min-w-0 flex-1 text-start"
          aria-expanded={open}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h5 className="truncate text-sm font-semibold text-gray-900 dark:text-white">{localizedName}</h5>
              <p className="mt-0.5 text-[11px] text-gray-500">
                {scope !== "tooth" && (
                  <span className="font-medium text-gray-700 dark:text-gray-200">
                    {t("treatments.wholeMouth", "Whole mouth")}
                    {" · "}
                  </span>
                )}
                {formatCurrency(totalPrice)} · {sessions.length} {t("odontogram.visitsFinished", "visits")}
              </p>
            </div>
            <ChevronDownIcon
              className={`mt-0.5 h-4 w-4 shrink-0 fill-current text-gray-400 transition-transform ${open ? "rotate-180" : ""}`}
            />
          </div>
        </button>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <Badge size="sm" color={statusColor(clinicalStatus)}>
            {t(`odontogram.clinicalStatus.${clinicalStatus}`, clinicalStatus.replaceAll("_", " "))}
          </Badge>
          {nonToothLifecycleAction}
          {canMutateClinical && addSessionAllowed && (
            <button
              type="button"
              onClick={() => {
                if (addingSession) {
                  resetSessionForm();
                  return;
                }
                setOpen(true);
                setAddingSession(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-brand-500 px-2 py-1 text-[11px] font-semibold text-white hover:bg-brand-600"
            >
              <PlusIcon className="h-3 w-3 fill-current" />
              {addingSession ? t("common.cancel", "Cancel") : t("odontogram.addSession", "Add session")}
            </button>
          )}
        </div>
      </div>

      {clinicalStatus === "cancelled" && treatment.cancellation_reason?.trim() && (
        <p className="border-t border-gray-100 px-3 py-2 text-xs text-rose-700 dark:border-gray-800 dark:text-rose-300">
          {t("treatments.cancellationReason", "Cancellation reason")}: {treatment.cancellation_reason}
        </p>
      )}

      {(extraMeta || showManagementActions) && (
        <div className="space-y-2 border-t border-gray-100 px-3 py-2.5 dark:border-gray-800">
          {extraMeta}
          {showManagementActions && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {treatment.invoice_id && onOpenInvoice && (
                <button
                  type="button"
                  onClick={() => onOpenInvoice(treatment.invoice_id!)}
                  className="rounded-lg border border-brand-100 bg-brand-50 px-2.5 py-1.5 text-xs font-medium text-brand-700 dark:border-brand-900 dark:bg-brand-950/40 dark:text-brand-300"
                >
                  {t("patientProfile.invoice", "Invoice")}
                </button>
              )}
              {manageStatus && (
                <>
                  <SelectMenu
                    aria-label={t("common.status", "Status")}
                    value={clinicalStatus}
                    onChange={(next) => void updateClinicalStatus(next as PatientTreatmentStatus)}
                    className="h-8 w-auto px-2.5 text-xs"
                    options={statusOptions.map((status) => ({
                      value: status,
                      label: t(`odontogram.clinicalStatus.${status}`, status.replaceAll("_", " ")),
                    }))}
                  />
                  {hasUnresolvedTeeth(treatment) && (
                    <span className="text-[10px] text-amber-600">
                      {t("treatments.completeTeethFirst", "Mark the remaining teeth first.")}
                    </span>
                  )}
                  {deleteAllowed && clinicalStatus !== "cancelled" && clinicalStatus !== "completed" && clinicalStatus !== "failed" && (
                    <button
                      type="button"
                      onClick={() => void deleteTreatment()}
                      className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    >
                      {t("patientProfile.delete", "Delete")}
                    </button>
                  )}
                  {(clinicalStatus === "failed" || clinicalStatus === "completed") && (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await patientTreatmentsApi.retreat(treatment.id);
                          toast.success(t("patientProfile.retreatmentCreated", "Retreatment created"));
                          await refreshAfterMutation();
                        } catch (err) {
                          toast.error(
                            apiErrorMessage(err, t("patientProfile.retreatmentFailed", "Failed to create retreatment"))
                          );
                        }
                      }}
                      className="text-xs font-medium text-rose-600"
                    >
                      {t("patientProfile.createRetreatment", "Create retreatment")}
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {open && (
        <div className="space-y-4 border-t border-gray-100 px-3 py-3 dark:border-gray-800">
          {scope === "tooth" ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h6 className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
                  {t("treatments.teeth", "Teeth")}
                </h6>
                {markTeeth && selectedTeeth.length > 0 && (
                  <button
                    type="button"
                    disabled={teethBusy}
                    onClick={markSelectedDone}
                    className="rounded-lg bg-emerald-500 px-2 py-1 text-[11px] font-semibold text-white disabled:opacity-50"
                  >
                    {t("treatments.markSelectedDone", "Mark selected done")} ({selectedTeeth.length})
                  </button>
                )}
              </div>
              {changePrice && markTeeth && (
                <div className="flex flex-wrap items-end gap-2 rounded-lg border border-dashed border-gray-200 p-2 dark:border-gray-700">
                  <label className="text-[11px] text-gray-500">
                    {t("treatments.applyUnitPrice", "Apply unit price to remaining teeth")}
                    <input
                      {...wholeUnitMoneyInputProps}
                      value={unitPriceDraft}
                      onChange={(event) => setUnitPriceDraft(event.target.value.replace(/[^\d]/g, ""))}
                      className="mt-1 block h-8 w-24 rounded-lg border border-gray-200 px-2 text-xs font-mono dark:border-gray-700 dark:bg-gray-900"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={teethBusy}
                    onClick={applyUnitToRemaining}
                    className="rounded-lg border border-brand-200 px-2 py-1 text-[11px] text-brand-700"
                  >
                    {t("common.apply", "Apply")}
                  </button>
                </div>
              )}
              <ul className="space-y-2">
                {teeth.map((tooth) => {
                  const isDone = tooth.status === "done";
                  const priceValue = priceDrafts[tooth.tooth_number] ?? String(tooth.price);
                  return (
                    <li
                      key={tooth.tooth_number}
                      className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-100 bg-gray-50/60 px-2 py-2 dark:border-gray-800 dark:bg-gray-900/40"
                    >
                      {markTeeth && (
                        <Checkbox
                          checked={selectedTeeth.includes(tooth.tooth_number)}
                          onChange={() => toggleSelectTooth(tooth.tooth_number)}
                        />
                      )}
                      <span className="font-mono text-xs font-semibold">{formatChartToothLabel(tooth.tooth_number)}</span>
                      <Badge size="sm" color={statusColor(tooth.status)}>
                        {t(toothStatusLabelKey(tooth.status), tooth.status.replaceAll("_", " "))}
                      </Badge>
                      <span className="ms-auto font-mono text-xs text-gray-600 dark:text-gray-300">
                        {changePrice && !isDone ? (
                          <input
                            {...wholeUnitMoneyInputProps}
                            dir="ltr"
                            value={priceValue}
                            onChange={(event) =>
                              setPriceDrafts((current) => ({
                                ...current,
                                [tooth.tooth_number]: event.target.value.replace(/[^\d]/g, ""),
                              }))
                            }
                            onBlur={() => saveToothPrice(tooth.tooth_number)}
                            className="h-7 w-20 rounded border border-gray-200 px-1 text-end dark:border-gray-700 dark:bg-gray-900"
                          />
                        ) : (
                          formatCurrency(Number(tooth.price))
                        )}
                      </span>
                      {canMutateClinical && markTeeth && (
                        <div className="flex flex-wrap gap-1">
                          {tooth.status === "planned" && (
                            <ActionChip
                              label={t("treatments.start", "Start")}
                              onClick={() => setToothStatus(tooth.tooth_number, "in_progress")}
                            />
                          )}
                          {tooth.status !== "done" && tooth.status !== "skipped" && (
                            <>
                              <ActionChip label={t("treatments.done", "Done")} onClick={() => setToothStatus(tooth.tooth_number, "done")} />
                              <ActionChip label={t("treatments.skip", "Skip")} onClick={() => setToothStatus(tooth.tooth_number, "skipped")} />
                            </>
                          )}
                          {(tooth.status === "done" || tooth.status === "skipped") && reopenTooth && (
                            <ActionChip
                              label={t("treatments.reopen", "Reopen")}
                              onClick={() => setToothStatus(tooth.tooth_number, "in_progress")}
                            />
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            <div className="rounded-lg border border-gray-100 bg-gray-50/60 px-3 py-3 dark:border-gray-800 dark:bg-gray-900/40">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-medium text-gray-700 dark:text-gray-200">
                  {t("treatments.wholeMouth", "Whole mouth")}
                </p>
                <Badge size="sm" color={statusColor(nonToothUnitStatus())}>
                  {t(toothStatusLabelKey(nonToothUnitStatus()), nonToothUnitStatus().replaceAll("_", " "))}
                </Badge>
                <span className="ms-auto font-mono text-xs text-gray-600 dark:text-gray-300">
                  {changePrice && !priceLocked ? (
                    <input
                      {...wholeUnitMoneyInputProps}
                      dir="ltr"
                      value={agreedPriceDraft}
                      aria-label={t("treatments.price", "Price")}
                      onChange={(event) => setAgreedPriceDraft(event.target.value.replace(/[^\d]/g, ""))}
                      onBlur={() => void saveAgreedPrice()}
                      className="h-7 w-20 rounded border border-gray-200 px-1 text-end dark:border-gray-700 dark:bg-gray-900"
                    />
                  ) : (
                    formatCurrency(totalPrice)
                  )}
                </span>
                {nonToothLifecycleAction}
              </div>
            </div>
          )}

          {addingSession && addSessionAllowed && (
            <SessionForm
              t={t}
              doctors={doctors}
              dentistId={dentistId}
              setDentistId={setDentistId}
              sessionDate={sessionDate}
              setSessionDate={setSessionDate}
              sessionNotes={sessionNotes}
              setSessionNotes={setSessionNotes}
              markSessionCompleted={markSessionCompleted}
              setMarkSessionCompleted={setMarkSessionCompleted}
              scope={scope}
              teeth={teeth.map((tooth) => tooth.tooth_number)}
              sessionTeeth={sessionTeeth}
              toggleSessionTooth={toggleSessionTooth}
              saving={sessionSaving}
              onSave={() => void addSession()}
            />
          )}

          <SessionHistory sessions={sessions} t={t} formatDateTime={formatDateTime} formatChartToothLabel={formatChartToothLabel} />
        </div>
      )}
    </article>
  );
};

function ActionChip({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-full border border-gray-200 bg-white px-2 py-0.5 text-[10px] font-medium text-gray-700 hover:border-brand-300 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
    >
      {label}
    </button>
  );
}

function SessionForm({
  t,
  doctors,
  dentistId,
  setDentistId,
  sessionDate,
  setSessionDate,
  sessionNotes,
  setSessionNotes,
  markSessionCompleted,
  setMarkSessionCompleted,
  scope,
  teeth,
  sessionTeeth,
  toggleSessionTooth,
  saving,
  onSave,
}: {
  t: (key: string, fallback: string) => string;
  doctors: Doctor[];
  dentistId: string;
  setDentistId: (value: string) => void;
  sessionDate: string;
  setSessionDate: (value: string) => void;
  sessionNotes: string;
  setSessionNotes: (value: string) => void;
  markSessionCompleted: boolean;
  setMarkSessionCompleted: (value: boolean) => void;
  scope: string;
  teeth: string[];
  sessionTeeth: string[];
  toggleSessionTooth: (num: string) => void;
  saving: boolean;
  onSave: () => void;
}) {
  return (
    <div className="space-y-3 rounded-xl border border-brand-100 bg-brand-50/60 p-3 dark:border-brand-900 dark:bg-brand-950/30">
      <p className="text-xs font-semibold text-brand-800 dark:text-brand-200">{t("odontogram.newSession", "Record what happened")}</p>
      <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-300">
        {t("odontogram.sessionDate", "Session date")}
        <DateInput
          value={sessionDate}
          onChange={setSessionDate}
          wrapperClassName="relative mt-1"
          className="h-9 w-full rounded-lg border border-gray-200 bg-white px-2 text-xs dark:border-gray-700 dark:bg-gray-900"
        />
      </label>
      <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-300">
        {t("odontogram.sessionDentist", "Session dentist")}
        <SelectMenu
          value={dentistId}
          onChange={setDentistId}
          placeholder={t("odontogram.selectDentist", "Select dentist")}
          className="mt-1 h-9 text-xs"
          options={doctors.map((doctor) => ({ value: doctor.id, label: doctor.name }))}
        />
      </label>
      {scope === "tooth" && teeth.length > 0 && (
        <div>
          <p className="text-[11px] font-medium text-gray-600 dark:text-gray-300">{t("treatments.sessionTeeth", "Teeth worked")}</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {teeth.map((num) => {
              const selected = sessionTeeth.includes(num);
              return (
                <button
                  key={num}
                  type="button"
                  onClick={() => toggleSessionTooth(num)}
                  className={`rounded-full border px-2 py-0.5 text-[11px] ${selected ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900"}`}
                >
                  {formatChartToothLabel(num)}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-300">
        {t("odontogram.whatHappened", "What happened")}
        <textarea
          value={sessionNotes}
          onChange={(event) => setSessionNotes(event.target.value)}
          rows={3}
          className="mt-1 w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs dark:border-gray-700 dark:bg-gray-900"
        />
      </label>
      <label className="flex items-center gap-2 text-[11px] text-gray-700 dark:text-gray-300">
        <Checkbox checked={markSessionCompleted} onChange={setMarkSessionCompleted} />
        {t("treatments.markVisitCompleted", "Mark this visit as completed")}
      </label>
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onSave}
          disabled={saving}
          className="rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
        >
          {saving ? t("common.saving", "Saving...") : t("odontogram.saveSession", "Save session")}
        </button>
      </div>
    </div>
  );
}

function SessionHistory({
  sessions,
  t,
  formatDateTime,
  formatChartToothLabel,
}: {
  sessions: TreatmentSession[];
  t: (key: string, fallback: string) => string;
  formatDateTime: (value: string) => string;
  formatChartToothLabel: (num: string) => string;
}) {
  if (sessions.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-gray-200 px-3 py-4 text-center text-xs text-gray-400 dark:border-gray-800">
        {t("odontogram.noSessions", "No visits yet. Add a session to record what happened.")}
      </p>
    );
  }

  return (
    <div>
      <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-gray-400">
        {t("odontogram.visitTimeline", "Visits, oldest first")}
      </p>
      <ol>
        {sessions.map((session, index) => (
          <li key={session.id} className="relative ps-5 pb-3 last:pb-0">
            {index < sessions.length - 1 && (
              <span className="absolute start-[6px] top-4 bottom-0 w-px bg-gray-200 dark:bg-gray-700" />
            )}
            <span
              className={`absolute start-0 top-3 h-3.5 w-3.5 rounded-full border-2 ${
                session.status === "completed" ? "border-emerald-500 bg-emerald-500" : "border-brand-400 bg-white dark:bg-gray-900"
              }`}
            />
            <div className="rounded-lg border border-gray-100 bg-gray-50/80 px-3 py-2.5 dark:border-gray-800 dark:bg-gray-800/40">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-gray-900 dark:text-white">
                    {formatDateTime(session.session_date)}
                    {session.dentist?.name ? ` · ${session.dentist.name}` : ""}
                  </div>
                  {(session.tooth_numbers || []).length > 0 && (
                    <p className="mt-0.5 text-[11px] text-gray-500">
                      {t("treatments.sessionTeeth", "Teeth worked")}:{" "}
                      {(session.tooth_numbers || []).map((n) => formatChartToothLabel(String(n))).join(", ")}
                    </p>
                  )}
                </div>
                <Badge size="sm" color={session.status === "completed" ? "success" : "info"}>
                  {t(`odontogram.sessionStatus.${session.status}`, session.status.replaceAll("_", " "))}
                </Badge>
              </div>
              {session.notes ? (
                <p className="mt-2 text-xs text-gray-700 dark:text-gray-200">{session.notes}</p>
              ) : (
                <p className="mt-2 text-[11px] italic text-gray-400">{t("odontogram.noSessionNotes", "No notes were recorded for this visit.")}</p>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
