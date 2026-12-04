"use client";

import React, { useState } from "react";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import { Modal } from "@/components/ui/modal";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useLocale } from "@/hooks";
import { formatPiasters, moneySign, parseTreasuryAmount, subtractMoney } from "../money";
import { treasuryErrorMessage, treasuryFieldErrors } from "../formError";
import { CloseTreasuryDayPayload } from "../types";
import { AmountInput } from "./AmountInput";

const NOTES_MAX = 1000;

interface CloseDayModalProps {
  isOpen: boolean;
  blind?: boolean;
  expectedCash?: string;
  onClose: () => void;
  onSubmit: (payload: CloseTreasuryDayPayload) => Promise<void>;
}

export function CloseDayModal({ isOpen, blind = false, expectedCash, onClose, onSubmit }: CloseDayModalProps) {
  const { t } = useLocale();
  const [counted, setCounted] = useState("");
  const [notes, setNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const hasCount = counted.trim() !== "";
  const countedPiasters = hasCount ? parseTreasuryAmount(counted, 0) : null;
  const difference =
    blind || countedPiasters === null || expectedCash == null
      ? null
      : subtractMoney(formatPiasters(countedPiasters), expectedCash);
  const notesRequired = !blind && difference !== null && moneySign(difference) !== "zero";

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

    if (blind && !hasCount) {
      setFieldErrors({
        counted_cash: [t("treasury.countRequiredToClose", "Count the cash to close the day.")],
      });
      return;
    }

    if (hasCount && (countedPiasters === null || (!blind && difference === null))) {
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
        counted_cash: countedPiasters === null ? undefined : formatPiasters(countedPiasters),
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

  return (
    <Modal isOpen={isOpen} onClose={handleClose} className="max-w-lg p-6">
      <h3 className="text-lg font-bold text-gray-900 dark:text-white">{t("treasury.closeTitle", "Close this day")}</h3>
      <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
        {blind
          ? t(
              "treasury.blindCloseWarning",
              "Count the cash in the drawer, then close. New payments will go to the next day.",
            )
          : t("treasury.closeWarning", "New payments will go to the next day.")}
      </p>
      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        {generalError && <FormErrorAlert message={generalError} />}
        <FormField
          label={
            blind
              ? t("treasury.requiredCount", "Counted cash")
              : t("treasury.optionalCount", "Counted cash (optional)")
          }
          required={blind}
          error={fieldErrors.counted_cash?.[0]}
        >
          <AmountInput
            label={
              blind
                ? t("treasury.requiredCount", "Counted cash")
                : t("treasury.optionalCount", "Counted cash (optional)")
            }
            value={counted}
            onChange={setCounted}
            disabled={isSubmitting}
          />
        </FormField>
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
            {isSubmitting ? <ToothSpinner size={16} /> : t("treasury.confirmClose", "Close day")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
