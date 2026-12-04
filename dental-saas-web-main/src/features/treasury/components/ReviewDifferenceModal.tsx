"use client";

import React, { useState } from "react";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import { Modal } from "@/components/ui/modal";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useLocale } from "@/hooks";
import { ApiError } from "@/lib/api";
import { treasuryErrorMessage, treasuryFieldErrors } from "../formError";

const NOTE_MAX = 1000;

interface ReviewDifferenceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (note?: string) => Promise<void>;
}

export function ReviewDifferenceModal({ isOpen, onClose, onSubmit }: ReviewDifferenceModalProps) {
  const { t } = useLocale();
  const [note, setNote] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  function reset() {
    setNote("");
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

    const trimmed = note.trim();
    if (trimmed.length > NOTE_MAX) {
      setFieldErrors({ note: [t("treasury.notesTooLong", "Notes are too long.")] });
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmit(trimmed || undefined);
      handleClose();
    } catch (err: unknown) {
      const fields = treasuryFieldErrors(err);
      const reviewMessage = err instanceof ApiError ? err.getFieldError("review") : undefined;
      setFieldErrors(fields.note ? { note: fields.note } : {});
      setGeneralError(
        reviewMessage ??
          (err instanceof ApiError
            ? treasuryErrorMessage(err, t("treasury.saveError", "Could not save."))
            : t("treasury.saveError", "Could not save.")),
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={handleClose} className="max-w-lg p-6">
      <h3 className="text-lg font-bold text-gray-900 dark:text-white">
        {t("treasury.reviewDifferenceTitle", "Mark difference as reviewed")}
      </h3>
      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        {generalError && <FormErrorAlert message={generalError} />}
        <FormField label={t("treasury.reviewNoteOptional", "Review note (optional)")} error={fieldErrors.note?.[0]}>
          <textarea
            aria-label={t("treasury.reviewNoteOptional", "Review note (optional)")}
            rows={3}
            maxLength={NOTE_MAX}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            disabled={isSubmitting}
            className="w-full px-3 py-2 border border-gray-300 rounded-md bg-white text-gray-900 dark:bg-gray-800 dark:border-gray-700 dark:text-white"
          />
        </FormField>
        <div className="flex justify-end gap-3">
          <button type="button" onClick={handleClose} disabled={isSubmitting} className="px-4 py-2 text-sm border rounded-md">
            {t("common.cancel", "Cancel")}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center px-4 py-2 text-sm text-white bg-brand-600 rounded-md disabled:opacity-50"
          >
            {isSubmitting ? <ToothSpinner size={16} /> : t("treasury.markReviewed", "Mark as reviewed")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
