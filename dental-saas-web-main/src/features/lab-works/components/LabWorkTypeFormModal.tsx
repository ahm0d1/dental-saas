"use client";

import React, { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { LabWorkType } from "@/types";
import { labWorkTypesApi } from "../api/labWorkTypesApi";

const inputClass =
  "w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden";

export function workNameKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

interface LabWorkTypeFormModalProps {
  isOpen: boolean;
  takenNames: string[];
  onClose: () => void;
  onSuccess: (type: LabWorkType) => void;
}

export const LabWorkTypeFormModal: React.FC<LabWorkTypeFormModalProps> = ({
  isOpen,
  takenNames,
  onClose,
  onSuccess,
}) => {
  const { t } = useLocale();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (!isOpen) return;
    setName("");
    setGeneralError(null);
    setFieldErrors({});
  }, [isOpen]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setGeneralError(null);
    setFieldErrors({});

    const trimmed = name.trim().replace(/\s+/g, " ");
    if (!trimmed) return;

    const key = workNameKey(trimmed);
    if (takenNames.some((item) => workNameKey(item) === key)) {
      setFieldErrors({ name: [t("labWorks.workTypeDuplicate", "This work is already in the list.")] });
      return;
    }

    setIsSubmitting(true);
    try {
      const saved = await labWorkTypesApi.createLabWorkType(trimmed);
      toast.success(t("labWorks.addWorkSuccess", "Work added to the list."));
      onSuccess(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setGeneralError(err.message);
        if (err.errors) setFieldErrors(err.errors);
      } else {
        setGeneralError(t("labWorks.workTypeSaveError", "Could not save the work name."));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      nested
      busy={isSubmitting}
      title={t("labWorks.addWorkTitle", "Add a work name")}
      className="max-w-md p-6"
    >
      <FormErrorAlert
        message={generalError}
        errors={fieldErrors}
        fieldLabels={{ name: t("labWorks.workName", "Work name") }}
      />
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormField
          label={t("labWorks.workName", "Work name")}
          required
          hint={t("labWorks.workNameHint", "Saved for this clinic, so you can pick it next time.")}
          error={fieldErrors.name}
        >
          <input
            className={inputClass}
            required
            autoFocus
            maxLength={255}
            value={name}
            placeholder={t("labWorks.workNamePlaceholder", "Arabic or English")}
            onChange={(event) => setName(event.target.value)}
          />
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
            {t("common.save", "Save")}
          </button>
        </div>
      </form>
    </Modal>
  );
};
