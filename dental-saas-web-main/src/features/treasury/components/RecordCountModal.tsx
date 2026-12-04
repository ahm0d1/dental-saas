"use client";

import React, { useState } from "react";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import { Modal } from "@/components/ui/modal";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useLocale } from "@/hooks";
import { formatPiasters, moneySign, parseTreasuryAmount, subtractMoney } from "../money";
import { treasuryErrorMessage, treasuryFieldErrors } from "../formError";
import { CountTreasuryDayPayload } from "../types";
import { AmountInput } from "./AmountInput";

const NOTES_MAX = 1000;

interface RecordCountModalProps {
  isOpen: boolean;
  blind?: boolean;
  /** Counting a day that is over: the drawer may already hold later money. */
  pastDay?: boolean;
  expectedCash?: string;
  onClose: () => void;
  onSubmit: (payload: CountTreasuryDayPayload) => Promise<void>;
}

export function RecordCountModal({ isOpen, blind = false, pastDay = false, expectedCash, onClose, onSubmit }: RecordCountModalProps) {
  const { t, formatCurrency } = useLocale();
  const [counted, setCounted] = useState("");
  const [notes, setNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const countedPiasters = parseTreasuryAmount(counted, 0);
  const difference =
    blind || countedPiasters === null || expectedCash == null
      ? null
      : subtractMoney(formatPiasters(countedPiasters), expectedCash);
  const sign = moneySign(difference);
  const notesRequired = !blind && sign !== "zero" && difference !== null;

  function reset() {
    setCounted("");
    setNotes("");
    setGeneralError(null);
    setFieldErrors({});
  }

  function handleClose() {
    reset();
    onClose();
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setGeneralError(null);
    setFieldErrors({});

    if (countedPiasters === null || (!blind && difference === null)) {
      setFieldErrors({
        counted_cash: [t("treasury.invalidAmount", "Enter an amount with at most two decimals.")],
      });
      return;
    }

    const trimmedNotes = notes.trim();
    if (notesRequired && !trimmedNotes) {
      setFieldErrors({
        notes: [t("treasury.notesRequiredDifference", "Notes are required when the count differs from the expected cash.")],
      });
      return;
    }
    if (trimmedNotes.length > NOTES_MAX) {
      setFieldErrors({ notes: [t("treasury.notesTooLong", "Notes are too long.")] });
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmit({
        counted_cash: formatPiasters(countedPiasters),
        notes: trimmedNotes || undefined,
      });
      handleClose();
    } catch (err: unknown) {
      setGeneralError(treasuryErrorMessage(err, t("treasury.saveError", "Could not save.")));
      setFieldErrors(treasuryFieldErrors(err));
    } finally {
      setIsSubmitting(false);
    }
  }

  const differenceClass =
    sign === "negative"
      ? "text-rose-600 dark:text-rose-400"
      : sign === "positive"
        ? "text-emerald-600 dark:text-emerald-400"
        : "text-gray-900 dark:text-white";

  return (
    <Modal isOpen={isOpen} onClose={handleClose} className="max-w-lg p-6">
      <h3 className="text-lg font-bold text-gray-900 dark:text-white">
        {t("treasury.countTitle", "Record cash count")}
      </h3>
      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        {generalError && <FormErrorAlert message={generalError} />}
        {pastDay && (
          <p
            data-testid="past-day-count-warning"
            className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100"
          >
            {t(
              "treasury.pastDayCountWarning",
              "This day is over. Enter the cash as it was at its close, without money paid in or taken out since.",
            )}
          </p>
        )}
        {!blind && expectedCash != null && (
          <p className="text-sm text-gray-600 dark:text-gray-300">
            {t("treasury.expectedCash", "Expected cash")}: {formatCurrency(expectedCash, "EGP", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
        )}
        <FormField label={t("treasury.countedCash", "Counted cash")} required error={fieldErrors.counted_cash?.[0]}>
          <AmountInput
            label={t("treasury.countedCash", "Counted cash")}
            value={counted}
            onChange={setCounted}
            disabled={isSubmitting}
          />
        </FormField>
        {!blind && (
          <p className={`text-sm font-semibold ${differenceClass}`} data-testid="count-difference">
            {t("treasury.difference", "Difference")}: {difference === null ? "—" : formatCurrency(difference, "EGP", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
        )}
        <FormField label={t("treasury.notes", "Notes")} required={notesRequired} error={fieldErrors.notes?.[0]}>
          <textarea
            aria-label={t("treasury.notes", "Notes")}
            rows={3}
            maxLength={NOTES_MAX}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            disabled={isSubmitting}
            className="w-full px-3 py-2 border border-gray-300 rounded-md bg-white text-gray-900 dark:bg-gray-800 dark:border-gray-700 dark:text-white"
          />
        </FormField>
        <div className="flex justify-end gap-3">
          <button type="button" onClick={handleClose} disabled={isSubmitting} className="px-4 py-2 text-sm border rounded-md">
            {t("common.cancel", "Cancel")}
          </button>
          <button type="submit" disabled={isSubmitting} className="inline-flex items-center px-4 py-2 text-sm text-white bg-brand-600 rounded-md disabled:opacity-50">
            {isSubmitting ? <ToothSpinner size={16} /> : t("treasury.recordCount", "Record cash count")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
