"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import Badge from "@/components/ui/badge/Badge";
import { AutoGrowTextarea } from "@/components/common/AutoGrowTextarea";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import { toothNotesApi } from "@/features/odontogram/api/toothNotesApi";
import { patientTreatmentsApi } from "@/features/treatments/api/treatmentsApi";
import { translateApiFieldErrors } from "@/features/treatments/utils/translateApiFieldErrors";
import { invalidateAfterTreatmentChange } from "@/features/treatments/utils/invalidateAfterTreatmentChange";
import { formatChartToothLabel } from "@/features/odontogram/utils/toothNames";
import { useCan, useLocale, usePermissions, useRole } from "@/hooks";
import { ApiError } from "@/lib/api";
import { queryKeys } from "@/lib/query/queryKeys";
import { canMarkTeeth, canReopenTooth } from "@/lib/treatmentUiRbac";
import { parseWholeUnitAmount, toWholeUnitAmount, wholeUnitMoneyInputProps } from "@/lib/wholeUnitMoneyInput";
import type { ToothNote, TreatmentToothStatus } from "@/types";
import { useConfirm } from "@/components/ui/confirm-dialog";

function statusBadgeColor(status: TreatmentToothStatus): "success" | "warning" | "info" | "error" | "light" {
  if (status === "done") return "success";
  if (status === "in_progress") return "warning";
  if (status === "skipped") return "error";
  if (status === "planned") return "info";
  return "light";
}

const statusAccent: Record<TreatmentToothStatus, string> = {
  planned: "border-s-sky-400",
  in_progress: "border-s-amber-400",
  done: "border-s-emerald-500",
  skipped: "border-s-gray-300",
};

export interface TreatmentToothInlineRowProps {
  patientId: string;
  treatmentId: string;
  toothNumber: string;
  toothRowId?: string;
  serviceLabel: string;
  status: TreatmentToothStatus;
  price: number;
  compact?: boolean;
  dentistName?: string | null;
  completedAt?: string | null;
  invoiceId?: string | null;
  invoiceStatus?: string | null;
  showMeta?: boolean;
  notes?: ToothNote[];
  showNotes?: boolean;
  onOpenInvoice?: (invoiceId: string) => void;
  onUpdated?: () => void | Promise<void>;
}

export const TreatmentToothInlineRow: React.FC<TreatmentToothInlineRowProps> = ({
  patientId,
  treatmentId,
  toothNumber,
  toothRowId,
  serviceLabel,
  status,
  price,
  compact = false,
  dentistName,
  completedAt,
  invoiceId,
  invoiceStatus,
  showMeta = false,
  notes = [],
  showNotes = false,
  onOpenInvoice,
  onUpdated,
}) => {
  const { t, formatCurrency, formatDate } = useLocale();
  const { role } = useRole();
  const { canChangePrice } = usePermissions();
  const queryClient = useQueryClient();

  const markTeeth = canMarkTeeth(role);
  const reopenTooth = canReopenTooth(role);
  const isDone = status === "done";
  const invoiceFullyRefunded = invoiceStatus === "refunded";
  const invoiceFullyPaid = invoiceStatus === "paid";
  const paidPricingTitle = t(
    "treatments.errors.paidInvoicePricingLocked",
    "Cannot change treatment pricing while its invoice is fully paid.",
  );
  const priceEditable =
    canChangePrice &&
    (status === "planned" || status === "in_progress") &&
    !invoiceFullyRefunded;

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [priceDraft, setPriceDraft] = useState(() => String(toWholeUnitAmount(Number(price))));
  const [repriceOpen, setRepriceOpen] = useState(false);

  useEffect(() => {
    setPriceDraft(String(toWholeUnitAmount(Number(price))));
    setRepriceOpen(false);
  }, [price, treatmentId, toothNumber]);

  const refresh = async () => {
    await invalidateAfterTreatmentChange(queryClient, { patientId, treatmentId });
    await onUpdated?.();
  };

  const savePrice = async () => {
    if (!priceEditable || busy || invoiceFullyPaid) return;
    if (priceDraft.trim() === "") return;
    const next = parseWholeUnitAmount(priceDraft);
    const unchanged = next === toWholeUnitAmount(Number(price));

    setError(null);
    setFieldErrors({});
    if (unchanged) {
      setRepriceOpen(false);
      return;
    }

    setBusy(true);
    try {
      await patientTreatmentsApi.updateTeeth(treatmentId, [
        { tooth_number: toothNumber, price: next },
      ]);
      await refresh();
      setRepriceOpen(false);
    } catch (err) {
      setPriceDraft(String(toWholeUnitAmount(Number(price))));
      if (err instanceof ApiError) {
        const fieldErrors = translateApiFieldErrors(err.errors, t);
        if (fieldErrors && Object.keys(fieldErrors).length > 0) {
          setFieldErrors(fieldErrors);
        } else {
          setError(err.message);
        }
      } else {
        setError(t("treatments.teethUpdateFailed", "Failed to update teeth"));
      }
    } finally {
      setBusy(false);
    }
  };

  const cancelReprice = () => {
    setPriceDraft(String(toWholeUnitAmount(Number(price))));
    setRepriceOpen(false);
  };

  const patch = async (payload: { status: TreatmentToothStatus }): Promise<boolean> => {
    setError(null);
    setFieldErrors({});
    setBusy(true);
    try {
      await patientTreatmentsApi.updateTeeth(treatmentId, [
        {
          tooth_number: toothNumber,
          ...payload,
        },
      ]);
      await refresh();
      return true;
    } catch (err) {
      if (err instanceof ApiError) {
        const fieldErrors = translateApiFieldErrors(err.errors, t);
        if (fieldErrors && Object.keys(fieldErrors).length > 0) {
          setFieldErrors(fieldErrors);
        } else {
          setError(err.message);
          if (err.status === 403) setError(err.message);
        }
      } else {
        setError(t("treatments.teethUpdateFailed", "Failed to update teeth"));
      }
      return false;
    } finally {
      setBusy(false);
    }
  };

  const actionButton = (
    label: string,
    nextStatus: TreatmentToothStatus,
    className: string
  ) => (
    <button
      type="button"
      disabled={busy}
      onClick={() => void patch({ status: nextStatus })}
      className={`inline-flex items-center rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${className}`}
    >
      {label}
    </button>
  );

  const statusActions = () => {
    if (!markTeeth) return null;
    if (status === "planned") {
      return actionButton(
        t("treatments.start", "Start"),
        "in_progress",
        "bg-amber-500 text-white shadow-xs hover:bg-amber-600"
      );
    }
    if (status === "in_progress") {
      return (
        <span className="flex flex-wrap gap-1.5">
          {actionButton(
            t("treatments.done", "Done"),
            "done",
            "bg-emerald-600 text-white shadow-xs hover:bg-emerald-700"
          )}
          {actionButton(
            t("treatments.skip", "Skip"),
            "skipped",
            "border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
          )}
        </span>
      );
    }
    if (status === "done" && reopenTooth) {
      return actionButton(
        t("treatments.reopen", "Reopen"),
        "in_progress",
        "border border-brand-200 bg-brand-50 text-brand-700 hover:bg-brand-100 dark:border-brand-800 dark:bg-brand-950 dark:text-brand-200"
      );
    }
    return null;
  };

  const priceInputClass =
    "h-7 w-20 rounded border border-gray-200 px-1 text-end font-mono text-xs dark:border-gray-700 dark:bg-gray-900";

  const priceInput = (
    <input
      {...wholeUnitMoneyInputProps}
      dir="ltr"
      disabled={busy || invoiceFullyPaid}
      title={invoiceFullyPaid ? paidPricingTitle : undefined}
      value={priceDraft}
      aria-label={t("treatments.price", "Price")}
      onChange={(event) => setPriceDraft(event.target.value.replace(/[^\d]/g, ""))}
      onBlur={() => {
        if (compact) void savePrice();
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          void savePrice();
        }
        if (event.key === "Escape" && !compact) {
          event.preventDefault();
          cancelReprice();
        }
      }}
      className={priceInputClass}
      autoFocus={!compact}
    />
  );

  const readOnlyPrice = (
    <span className="font-mono text-xs font-semibold text-gray-800 dark:text-gray-100">
      {formatCurrency(price)}
    </span>
  );

  const priceControl = !priceEditable ? (
    readOnlyPrice
  ) : compact ? (
    priceInput
  ) : repriceOpen ? (
    <div className="space-y-2">
      {priceInput}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          disabled={busy || invoiceFullyPaid}
          onClick={() => void savePrice()}
          className="rounded-lg bg-brand-500 px-2 py-1 text-[11px] font-semibold text-white hover:bg-brand-600 disabled:opacity-50"
        >
          {t("treatments.savePrice", "Save price")}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={cancelReprice}
          className="rounded-lg border border-gray-200 px-2 py-1 text-[11px] font-medium text-gray-600 dark:border-gray-700 dark:text-gray-300"
        >
          {t("treatments.cancelReprice", "Cancel")}
        </button>
      </div>
    </div>
  ) : (
    <div className="flex flex-wrap items-center gap-2">
      {readOnlyPrice}
      <button
        type="button"
        disabled={busy || invoiceFullyPaid}
        title={invoiceFullyPaid ? paidPricingTitle : undefined}
        onClick={() => {
          if (invoiceFullyPaid) return;
          setRepriceOpen(true);
        }}
        className="rounded-lg border border-brand-200 bg-brand-50 px-2 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-100 disabled:opacity-50 dark:border-brand-800 dark:bg-brand-950/40 dark:text-brand-200"
      >
        {t("treatments.reprice", "Reprice")}
      </button>
    </div>
  );

  if (compact) {
    return (
      <li
        data-tooth-row-id={toothRowId}
        className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-100 px-2 py-1.5 text-xs dark:border-gray-800"
      >
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <span className="font-mono text-xs font-semibold">{formatChartToothLabel(toothNumber)}</span>
          <Badge size="sm" color={statusBadgeColor(status)}>
            {t(`treatments.toothStatus.${status}`, status.replaceAll("_", " "))}
          </Badge>
          {priceControl}
          {statusActions()}
        </div>
        <FormErrorAlert message={error} errors={fieldErrors} hideFieldKeys={["invoice"]} />
      </li>
    );
  }

  const endedLabel = completedAt
    ? formatDate(completedAt)
    : isDone
      ? "—"
      : t("odontogram.notEndedYet", "Not finished yet");

  return (
    <li
      data-tooth-row-id={toothRowId}
      className={`rounded-md border border-gray-200 border-s-4 bg-white px-2.5 py-2 shadow-xs dark:border-gray-800 dark:bg-gray-900 ${statusAccent[status]}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-gray-900 dark:text-white">{serviceLabel}</div>
          <div className="mt-0.5">
            <Badge size="sm" color={statusBadgeColor(status)}>
              {t(`treatments.toothStatus.${status}`, status.replaceAll("_", " "))}
            </Badge>
          </div>
        </div>
        {statusActions()}
      </div>

      {showMeta && (
        <dl className="mt-2 grid grid-cols-2 gap-1.5 text-xs">
          <div className="rounded-md bg-gray-50 px-2 py-1.5 dark:bg-gray-800/60">
            <dt className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">
              {t("odontogram.treatingDoctor", "Doctor")}
            </dt>
            <dd className="mt-0.5 font-medium text-gray-800 dark:text-gray-100">
              {dentistName?.trim() || t("odontogram.noDoctorAssigned", "No doctor assigned")}
            </dd>
          </div>
          <div className="rounded-md bg-gray-50 px-2 py-1.5 dark:bg-gray-800/60">
            <dt className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">
              {t("odontogram.endedOn", "Ended")}
            </dt>
            <dd className="mt-0.5 font-medium text-gray-800 dark:text-gray-100">{endedLabel}</dd>
          </div>
        </dl>
      )}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-2 dark:border-gray-800">
        {priceControl}
        {invoiceId &&
          (onOpenInvoice ? (
            <button
              type="button"
              onClick={() => onOpenInvoice(invoiceId)}
              className="inline-flex items-center rounded-lg border border-brand-100 bg-brand-50 px-2.5 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-100 dark:border-brand-900 dark:bg-brand-950/40 dark:text-brand-300"
            >
              {t("patientProfile.invoice", "Invoice")}
            </button>
          ) : (
            <Link
              href={`/invoices/${invoiceId}`}
              className="inline-flex items-center rounded-lg border border-brand-100 bg-brand-50 px-2.5 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-100 dark:border-brand-900 dark:bg-brand-950/40 dark:text-brand-300"
            >
              {t("patientProfile.invoice", "Invoice")}
            </Link>
          ))}
      </div>
      <FormErrorAlert message={error} errors={fieldErrors} hideFieldKeys={["invoice"]} />
      {showNotes && toothRowId && (
        <ProcedureToothNotes patientId={patientId} toothRowId={toothRowId} notes={notes} />
      )}
    </li>
  );
};

function ProcedureToothNotes({
  patientId,
  toothRowId,
  notes,
}: {
  patientId: string;
  toothRowId: string;
  notes: ToothNote[];
}) {
  const { t, formatDateTime } = useLocale();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const canView = useCan("toothRecord:view");
  const canCreate = useCan("toothRecord:create");
  const queryClient = useQueryClient();
  const [composing, setComposing] = useState(false);
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    setComposing(false);
    setBody("");
    setNoteError(null);
  }, [toothRowId]);

  const visibleNotes = useMemo(
    () =>
      notes
        .slice()
        .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id)),
    [notes]
  );

  if (!canView) return null;

  const refreshNotes = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.patients.toothNotes(patientId) });

  const addNote = async () => {
    const text = body.trim();
    if (!text || saving) return;
    setSaving(true);
    setNoteError(null);
    try {
      await toothNotesApi.create(patientId, { patient_treatment_tooth_id: toothRowId, body: text });
      setBody("");
      setComposing(false);
      await refreshNotes();
    } catch (err) {
      setNoteError(
        err instanceof Error && err.message
          ? err.message
          : t("patientProfile.createFailed", "Failed to create treatment")
      );
    } finally {
      setSaving(false);
    }
  };

  const deleteNote = async (noteId: string) => {
    if (deletingId) return;
    const ok = await confirm({
      title: t("odontogram.confirmDelete", "Delete this note?"),
      confirmLabel: t("common.delete", "Delete"),
    });
    if (!ok) return;
    setDeletingId(noteId);
    try {
      await toothNotesApi.delete(noteId);
      await refreshNotes();
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="mt-2 space-y-2 border-t border-gray-100 pt-2 dark:border-gray-800" data-testid="tooth-notes">
      {confirmDialog}
      <div className="flex items-center justify-between gap-2">
        <h6 className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
          {t("odontogram.notes", "Notes")}
        </h6>
        {canCreate && !composing && (
          <button
            type="button"
            onClick={() => setComposing(true)}
            className="text-xs font-medium text-brand-600 hover:text-brand-700 dark:text-brand-300"
          >
            {t("odontogram.addNote", "+ Add note")}
          </button>
        )}
      </div>

      {canCreate && composing && (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault();
            void addNote();
          }}
        >
          <AutoGrowTextarea
            minRows={2}
            value={body}
            maxLength={2000}
            disabled={saving}
            onChange={(event) => {
              setBody(event.target.value);
              setNoteError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                void addNote();
              }
            }}
            placeholder={t("odontogram.notesPlaceholder", "Write a note about this tooth...")}
            aria-label={t("odontogram.notes", "Notes")}
            className="w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs dark:border-gray-700 dark:bg-gray-900"
          />
          <FormErrorAlert message={noteError} />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setBody("");
                setNoteError(null);
                setComposing(false);
              }}
              className="inline-flex items-center justify-center rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              {t("common.cancel", "Cancel")}
            </button>
            <button
              type="submit"
              disabled={saving || body.trim() === ""}
              className="inline-flex items-center justify-center rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-600 disabled:opacity-50"
            >
              {saving ? t("common.saving", "Saving...") : t("common.save", "Save")}
            </button>
          </div>
        </form>
      )}

      {visibleNotes.length > 0 && (
        <ul className="space-y-2">
          {visibleNotes.map((note) => (
            <li key={note.id} className="rounded-lg border border-gray-100 px-3 py-2 dark:border-gray-800">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-medium text-gray-800 dark:text-gray-100">
                  {note.created_by?.name?.trim() || t("odontogram.noDoctorAssigned", "No doctor assigned")}
                </p>
                <time className="shrink-0 text-[11px] text-gray-400" dateTime={note.created_at}>
                  {formatDateTime(note.created_at)}
                </time>
              </div>
              <p className="mt-1 whitespace-pre-line text-sm text-gray-700 dark:text-gray-200">{note.body}</p>
              {note.can_delete && (
                <button
                  type="button"
                  onClick={() => void deleteNote(note.id)}
                  disabled={deletingId === note.id}
                  className="mt-2 text-[11px] font-medium text-rose-600 hover:text-rose-700 disabled:opacity-50 dark:text-rose-400"
                >
                  {t("odontogram.delete", "Delete")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
