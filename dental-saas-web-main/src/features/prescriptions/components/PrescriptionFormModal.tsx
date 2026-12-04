"use client";

import React, { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import { SearchableCombobox } from "@/components/common/SearchableCombobox";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { Medicine, Prescription } from "@/types";
import { medicinesApi } from "@/features/medicines/api/medicinesApi";
import { PrescriptionPayload, prescriptionsApi } from "../api/prescriptionsApi";
import {
  DraftPrescriptionItem,
  appendDraftItem,
  draftFromCustomName,
  draftFromMedicine,
  draftItemErrors,
  draftsFromPrescription,
  removeDraftItem,
  toPrescriptionItems,
  updateDraftItem,
} from "../utils/prescriptionItems";

interface PrescriptionFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  patientId: string;
  appointmentId?: string | null;
  prescription?: Prescription | null;
  onSuccess: (prescription: Prescription) => void;
}

const inputClass =
  "w-full px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden";

function newKey(): string {
  return `row-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function blankToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export const PrescriptionFormModal: React.FC<PrescriptionFormModalProps> = ({
  isOpen,
  onClose,
  patientId,
  appointmentId,
  prescription,
  onSuccess,
}) => {
  const { t } = useLocale();
  const { toast } = useToast();

  const [items, setItems] = useState<DraftPrescriptionItem[]>([]);
  const [notes, setNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const [medicineQuery, setMedicineQuery] = useState("");
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [medicinesLoading, setMedicinesLoading] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerKey, setPickerKey] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    if (prescription) {
      setItems(draftsFromPrescription(prescription.items ?? []));
      setNotes(prescription.notes ?? "");
    } else {
      setItems([]);
      setNotes("");
    }
    setGeneralError(null);
    setFieldErrors({});
    setMedicineQuery("");
    setPickerKey((key) => key + 1);
  }, [isOpen, prescription]);

  useEffect(() => {
    if (!isOpen || !pickerOpen) return;

    const search = medicineQuery.trim();
    setMedicinesLoading(true);
    let cancelled = false;
    const timer = setTimeout(() => {
      medicinesApi
        .getMedicines({
          search: search ? search.slice(0, 100) : undefined,
          is_active: true,
          per_page: 15,
        })
        .then((result) => {
          if (!cancelled) setMedicines(result.items);
        })
        .catch(() => {
          if (!cancelled) setMedicines([]);
        })
        .finally(() => {
          if (!cancelled) setMedicinesLoading(false);
        });
    }, search ? 300 : 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isOpen, pickerOpen, medicineQuery]);

  const isEdit = !!prescription;

  const showError = (err: unknown) => {
    if (err instanceof ApiError) {
      if (err.status === 403) {
        setGeneralError(t("prescriptions.forbidden", "You can only change prescriptions you wrote."));
        return;
      }
      setGeneralError(err.message);
      if (err.errors) setFieldErrors(err.errors);
      return;
    }
    setGeneralError(t("common.unexpectedError", "An unexpected error occurred. Please try again."));
  };

  const addRow = (row: DraftPrescriptionItem) => {
    const next = appendDraftItem(items, row);
    if (!next) {
      setGeneralError(t("prescriptions.validation.itemsMax", "A prescription can include at most 30 medicines."));
      return;
    }
    setItems(next);
    setGeneralError(null);
    setMedicineQuery("");
    setPickerKey((key) => key + 1);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setGeneralError(null);

    const localErrors = draftItemErrors(items);
    if (Object.keys(localErrors).length > 0) {
      const mapped: Record<string, string[]> = {};
      Object.entries(localErrors).forEach(([field, key]) => {
        mapped[field] = [t(key, key)];
      });
      setFieldErrors(mapped);
      return;
    }
    setFieldErrors({});

    const payload: PrescriptionPayload = {
      notes: blankToNull(notes),
      items: toPrescriptionItems(items),
    };
    if (!isEdit && appointmentId) {
      payload.appointment_id = appointmentId;
    }

    setIsSubmitting(true);
    try {
      const saved = prescription
        ? await prescriptionsApi.updatePrescription(prescription.id, payload)
        : await prescriptionsApi.createPrescription(patientId, payload);
      toast.success(
        prescription
          ? t("prescriptions.updateSuccess", "Prescription updated")
          : t("prescriptions.createSuccess", "Prescription saved")
      );
      onSuccess(saved);
      onClose();
    } catch (err) {
      showError(err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const summaryErrors = Object.fromEntries(
    Object.entries(fieldErrors).filter(([field]) => !field.startsWith("items."))
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      busy={isSubmitting}
      title={
        isEdit
          ? t("prescriptions.editTitle", "Edit prescription")
          : t("prescriptions.createTitle", "New prescription")
      }
      className="max-w-4xl p-6"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormErrorAlert message={generalError} errors={summaryErrors} />

        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <FormField label={t("prescriptions.medicineSearch", "Add a medicine")}>
              <SearchableCombobox<Medicine>
                key={pickerKey}
                value=""
                dir="auto"
                filterLocally={false}
                resetQueryOnSelect
                options={medicines}
                isLoading={medicinesLoading}
                getOptionValue={(medicine) => medicine.id}
                getOptionLabel={(medicine) => medicine.name}
                onQueryChange={setMedicineQuery}
                onOpenChange={setPickerOpen}
                onChange={(_id, medicine) => {
                  if (medicine) addRow(draftFromMedicine(medicine, newKey()));
                }}
                ariaLabel={t("prescriptions.medicineSearch", "Add a medicine")}
                placeholder={t("prescriptions.medicineSearchPlaceholder", "Search the medicine library")}
                emptyMessage={t("prescriptions.medicineEmpty", "No matching medicines")}
                loadingMessage={t("prescriptions.medicineLoading", "Searching medicines...")}
              />
            </FormField>
          </div>
          <button
            type="button"
            disabled={!medicineQuery.trim() || isSubmitting}
            onClick={() => addRow(draftFromCustomName(medicineQuery, newKey()))}
            className="h-10 shrink-0 rounded-lg border border-gray-200 px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            {t("prescriptions.addCustom", "Add custom name")}
          </button>
        </div>

        {fieldErrors.items?.[0] && (
          <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{fieldErrors.items[0]}</p>
        )}

        <div className="space-y-3">
          {items.map((item, index) => (
            <div
              key={item.key}
              className="rounded-lg border border-gray-200 p-3 dark:border-gray-800"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                  {t("prescriptions.itemLabel", "Medicine {number}").replace("{number}", String(index + 1))}
                </p>
                <button
                  type="button"
                  onClick={() => setItems(removeDraftItem(items, item.key))}
                  className="text-xs font-semibold text-rose-600 hover:text-rose-700"
                >
                  {t("prescriptions.removeItem", "Remove")}
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField
                  label={t("medicines.name", "Name")}
                  required
                  error={[
                  ...(fieldErrors[`items.${index}.name`] ?? []),
                  ...(fieldErrors[`items.${index}.medicine_id`] ?? []),
                ]}
                >
                  <input
                    type="text"
                    dir="auto"
                    maxLength={255}
                    value={item.name}
                    onChange={(event) =>
                      setItems(updateDraftItem(items, item.key, { name: event.target.value }))
                    }
                    className={`${inputClass} h-10`}
                  />
                </FormField>
                <FormField label={t("prescriptions.dose", "Dose")} error={fieldErrors[`items.${index}.dose`]}>
                  <input
                    type="text"
                    dir="auto"
                    maxLength={255}
                    placeholder={t("medicines.defaultDosePlaceholder", "e.g. 500 mg")}
                    value={item.dose}
                    onChange={(event) =>
                      setItems(updateDraftItem(items, item.key, { dose: event.target.value }))
                    }
                    className={`${inputClass} h-10`}
                  />
                </FormField>
                <FormField
                  label={t("prescriptions.frequency", "Frequency")}
                  error={fieldErrors[`items.${index}.frequency`]}
                >
                  <input
                    type="text"
                    dir="auto"
                    maxLength={255}
                    placeholder={t("medicines.defaultFrequencyPlaceholder", "e.g. 3 times a day")}
                    value={item.frequency}
                    onChange={(event) =>
                      setItems(updateDraftItem(items, item.key, { frequency: event.target.value }))
                    }
                    className={`${inputClass} h-10`}
                  />
                </FormField>
                <FormField
                  label={t("prescriptions.duration", "Duration")}
                  error={fieldErrors[`items.${index}.duration`]}
                >
                  <input
                    type="text"
                    dir="auto"
                    maxLength={255}
                    placeholder={t("medicines.defaultDurationPlaceholder", "e.g. 5 days")}
                    value={item.duration}
                    onChange={(event) =>
                      setItems(updateDraftItem(items, item.key, { duration: event.target.value }))
                    }
                    className={`${inputClass} h-10`}
                  />
                </FormField>
                <FormField
                  className="sm:col-span-2"
                  label={t("prescriptions.instructions", "Instructions")}
                  error={fieldErrors[`items.${index}.instructions`]}
                >
                  <textarea
                    dir="auto"
                    maxLength={5000}
                    rows={2}
                    placeholder={t("medicines.defaultInstructionsPlaceholder", "e.g. After food")}
                    value={item.instructions}
                    onChange={(event) =>
                      setItems(updateDraftItem(items, item.key, { instructions: event.target.value }))
                    }
                    className={inputClass}
                  />
                </FormField>
              </div>
            </div>
          ))}
        </div>

        <FormField label={t("prescriptions.notes", "Notes")} error={fieldErrors.notes}>
          <textarea
            dir="auto"
            maxLength={5000}
            rows={3}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder={t("prescriptions.notesPlaceholder", "Optional notes for this prescription")}
            className={inputClass}
          />
        </FormField>

        <div className="flex items-center justify-end gap-3 border-t border-gray-100 pt-4 dark:border-gray-800">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 disabled:opacity-50"
          >
            {isSubmitting && <ToothSpinner size={16} color="#ffffff" />}
            <span>
              {isEdit ? t("common.saveChanges", "Save Changes") : t("prescriptions.newButton", "New prescription")}
            </span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
