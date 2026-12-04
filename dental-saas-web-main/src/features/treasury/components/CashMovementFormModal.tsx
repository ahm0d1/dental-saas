"use client";

import React, { useEffect, useRef, useState } from "react";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import { Modal } from "@/components/ui/modal";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useCan, useLocale } from "@/hooks";
import { ApiError } from "@/lib/api";
import { formatPiasters, parseTreasuryAmount } from "../money";
import { treasuryErrorMessage, treasuryFieldErrors } from "../formError";
import {
  CASH_MOVEMENT_TYPES,
  CashMovementType,
  CreateCashMovementPayload,
  NOTES_REQUIRED_MOVEMENT_TYPES,
} from "../types";
import { useCashOutCheck } from "../hooks/useCashOutCheck";
import { AmountInput } from "./AmountInput";
import { SelectMenu } from "@/components/form/SelectMenu";

const NOTES_MAX = 500;

interface CashMovementFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (payload: CreateCashMovementPayload, idempotencyKey: string) => Promise<void>;
}

export function CashMovementFormModal({ isOpen, onClose, onSubmit }: CashMovementFormModalProps) {
  const { t } = useLocale();
  const canWithdraw = useCan("cashMovement:withdraw");
  const { check: confirmCashOut, dialog: cashOutDialog } = useCashOutCheck(isOpen);
  const movementTypes = canWithdraw
    ? CASH_MOVEMENT_TYPES
    : CASH_MOVEMENT_TYPES.filter((option) => option === "cash_in");
  const [type, setType] = useState<CashMovementType>(canWithdraw ? "owner_withdrawal" : "cash_in");
  const [amount, setAmount] = useState("");

  useEffect(() => {
    if (!canWithdraw && type !== "cash_in") {
      setType("cash_in");
    }
  }, [canWithdraw, type]);
  const [notes, setNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const idempotencyKey = useRef(crypto.randomUUID());

  useEffect(() => {
    if (!isOpen) return;
    idempotencyKey.current = crypto.randomUUID();
  }, [isOpen]);

  const notesRequired = NOTES_REQUIRED_MOVEMENT_TYPES.includes(type);

  function reset() {
    setType(canWithdraw ? "owner_withdrawal" : "cash_in");
    setAmount("");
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

    const piasters = parseTreasuryAmount(amount, 1);
    const trimmedNotes = notes.trim();
    const nextErrors: Record<string, string[]> = {};

    if (piasters === null) {
      const digitsOnly = amount.trim().replace(/,/g, "");
      nextErrors.amount = [
        digitsOnly !== "" && parseTreasuryAmount(amount, 0) === 0
          ? t("treasury.amountMinimum", "Enter an amount of at least 0.01.")
          : t("treasury.invalidAmount", "Enter an amount with at most two decimals."),
      ];
    }
    if (notesRequired && !trimmedNotes) {
      nextErrors.notes = [t("treasury.notesRequired", "Notes are required for cash in and cash out.")];
    } else if (trimmedNotes.length > NOTES_MAX) {
      nextErrors.notes = [t("treasury.notesTooLong", "Notes are too long.")];
    }
    if (Object.keys(nextErrors).length > 0 || piasters === null) {
      setFieldErrors(nextErrors);
      return;
    }
    if (type !== "cash_in" && !(await confirmCashOut(formatPiasters(piasters)))) return;

    setIsSubmitting(true);
    try {
      await onSubmit({
        type,
        amount: formatPiasters(piasters),
        notes: trimmedNotes || undefined,
      }, idempotencyKey.current);
      handleClose();
    } catch (err: unknown) {
      setGeneralError(treasuryErrorMessage(err, t("treasury.saveError", "Could not save.")));
      setFieldErrors(treasuryFieldErrors(err));
      if (err instanceof ApiError && err.status !== 409 && err.errors?.idempotency_key) {
        idempotencyKey.current = crypto.randomUUID();
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      busy={isSubmitting}
      title={t("treasury.movementTitle", "Record cash movement")}
      className="max-w-lg p-6"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {generalError && <FormErrorAlert message={generalError} />}
        <FormField label={t("treasury.movementType", "Movement type")} required error={fieldErrors.type?.[0]}>
          <SelectMenu
            aria-label={t("treasury.movementType", "Movement type")}
            value={type}
            onChange={(next) => setType(next as CashMovementType)}
            disabled={isSubmitting}
            options={movementTypes.map((option) => ({
              value: option,
              label: t(`treasury.movementTypes.${option}`, option),
            }))}
          />
        </FormField>
        <FormField label={t("treasury.amount", "Amount")} required error={fieldErrors.amount?.[0]}>
          <AmountInput
            label={t("treasury.amount", "Amount")}
            value={amount}
            onChange={setAmount}
            disabled={isSubmitting}
          />
        </FormField>
        <FormField
          label={t("treasury.notes", "Notes")}
          required={notesRequired}
          error={fieldErrors.notes?.[0]}
        >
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
          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md dark:bg-gray-800 dark:text-gray-300 dark:border-gray-700"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center px-4 py-2 text-sm font-medium text-white bg-brand-600 rounded-md disabled:opacity-50"
          >
            {isSubmitting ? <ToothSpinner size={16} /> : t("treasury.saveMovement", "Save movement")}
          </button>
        </div>
      </form>
      {cashOutDialog}
    </Modal>
  );
}
