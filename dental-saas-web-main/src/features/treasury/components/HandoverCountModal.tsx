"use client";

import React, { useState } from "react";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import { Modal } from "@/components/ui/modal";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useLocale } from "@/hooks";
import { ApiError } from "@/lib/api";
import { formatPiasters, parseTreasuryAmount } from "../money";
import { treasuryErrorMessage, treasuryFieldErrors } from "../formError";
import { HandoverCountPayload } from "../types";
import { AmountInput } from "./AmountInput";

const NOTES_MAX = 1000;

interface HandoverCountModalProps {
  isOpen: boolean;
  mode: "hand" | "receive";
  onClose: () => void;
  onSubmit: (payload: HandoverCountPayload) => Promise<void>;
}

export function HandoverCountModal({ isOpen, mode, onClose, onSubmit }: HandoverCountModalProps) {
  const { t } = useLocale();
  const [counted, setCounted] = useState("");
  const [notes, setNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const title = mode === "hand"
    ? t("treasury.handOverTitle", "Hand over the drawer")
    : t("treasury.receiveTitle", "Receive the drawer");
  const submitLabel = mode === "hand"
    ? t("treasury.handOverDrawer", "Hand over the drawer")
    : t("treasury.receiveDrawer", "Receive the drawer");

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
    if (isSubmitting) return;
    setGeneralError(null);
    setFieldErrors({});

    const countedPiasters = parseTreasuryAmount(counted, 0);
    if (countedPiasters === null) {
      setFieldErrors({
        counted_cash: [t("treasury.invalidAmount", "Enter an amount with at most two decimals.")],
      });
      return;
    }

    const trimmedNotes = notes.trim();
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
      const fields = treasuryFieldErrors(err);
      setFieldErrors(fields);
      if (!fields.handover?.length) {
        setGeneralError(
          err instanceof ApiError
            ? treasuryErrorMessage(err, t("treasury.saveError", "Could not save."))
            : t("treasury.saveError", "Could not save."),
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={handleClose} className="max-w-lg p-6">
      <h3 className="text-lg font-bold text-gray-900 dark:text-white">{title}</h3>
      {mode === "hand" && (
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
          {t("treasury.handOverHint", "Count the cash in the drawer and hand it over.")}
        </p>
      )}
      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        {generalError && <FormErrorAlert message={generalError} />}
        {fieldErrors.handover?.[0] && (
          <p role="alert" className="text-sm font-medium text-rose-600 dark:text-rose-400">
            {fieldErrors.handover[0]}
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
        <FormField label={t("treasury.notes", "Notes")} error={fieldErrors.notes?.[0]}>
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
            {isSubmitting ? <ToothSpinner size={16} /> : submitLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}
