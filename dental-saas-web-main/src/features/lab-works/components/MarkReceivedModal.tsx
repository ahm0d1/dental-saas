"use client";

import React, { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/common/FormField";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useClinicHours } from "@/features/clinic/hours/useClinicHours";
import { useLocale } from "@/hooks";
import { clinicTodayDateString } from "../utils/labWorkDates";
import { DateInput } from "@/components/form/DateInput";

const inputClass =
  "w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden";

interface MarkReceivedModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (receivedOn: string) => Promise<void>;
}

export const MarkReceivedModal: React.FC<MarkReceivedModalProps> = ({ isOpen, onClose, onConfirm }) => {
  const { t } = useLocale();
  const { timezone } = useClinicHours();
  const today = clinicTodayDateString(timezone);
  const [receivedOn, setReceivedOn] = useState(today);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) setReceivedOn(today);
  }, [isOpen, today]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} className="max-w-md p-6">
      <h3 className="text-lg font-semibold text-gray-800 dark:text-white mb-4">
        {t("labWorks.markReceived", "Mark received")}
      </h3>
      <form
        className="space-y-4"
        onSubmit={async (event) => {
          event.preventDefault();
          setIsSubmitting(true);
          try {
            await onConfirm(receivedOn);
            onClose();
          } catch {
            // The caller shows the error.
          } finally {
            setIsSubmitting(false);
          }
        }}
      >
        <FormField label={t("labWorks.receivedOn", "Received")} required>
          <DateInput required aria-label={t("labWorks.receivedOn", "Received")} className={inputClass} value={receivedOn} onChange={setReceivedOn} />
        </FormField>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200">
            {t("common.cancel", "Cancel")}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-brand-500 rounded-md hover:bg-brand-600 disabled:opacity-60"
          >
            {isSubmitting && <ToothSpinner size={16} color="#ffffff" />}
            {t("labWorks.markReceived", "Mark received")}
          </button>
        </div>
      </form>
    </Modal>
  );
};
