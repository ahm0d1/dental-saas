"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import ToothSpinner from "@/components/common/ToothSpinner";
import { PatientSelect } from "@/features/appointments/components/PatientSelect";
import { DoctorSelect } from "@/features/appointments/components/DoctorSelect";
import { useClinicHours } from "@/features/clinic/hours/useClinicHours";
import { clinicTodayDateString } from "@/features/lab-works/utils/labWorkDates";
import { ServiceSelect } from "@/features/treatments/components/ServiceSelect";
import { useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { formatTimeAmPm } from "@/lib/dateUtils";
import { WaitlistEntry } from "../types";
import { useCreateWaitlistEntry, useUpdateWaitlistEntry } from "../hooks/useWaitlistMutations";
import {
  emptyWaitlistForm,
  mapWaitlistFormToPayload,
  mapWaitlistFormToUpdatePayload,
  validateWaitlistForm,
  waitlistEntryToForm,
  waitlistPeriodPresets,
  WAITLIST_DURATION_MAX,
  WAITLIST_DURATION_MIN,
  WaitlistClientErrorCode,
  WaitlistClientErrors,
  WaitlistFormValues,
  WaitlistPeriod,
} from "../utils/waitlistFormPayload";
import { DateInput } from "@/components/form/DateInput";
import { TimeSelect } from "@/components/form/TimeSelect";

interface WaitlistEntryModalProps {
  isOpen: boolean;
  onClose: () => void;
  entry?: WaitlistEntry | null;
}

const inputClass =
  "h-10 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 focus:border-brand-500 focus:outline-hidden dark:border-gray-800 dark:bg-gray-900 dark:text-white";

const periodButtonClass = (active: boolean) =>
  `flex-1 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
    active
      ? "bg-brand-500 text-white"
      : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
  }`;

export const WaitlistEntryModal: React.FC<WaitlistEntryModalProps> = ({ isOpen, onClose, entry }) => {
  const { t, locale } = useLocale();
  const isArabic = locale === "ar";
  const { toast } = useToast();
  const { timezone, schedule } = useClinicHours();
  const createEntry = useCreateWaitlistEntry();
  const updateEntry = useUpdateWaitlistEntry();

  const [form, setForm] = useState<WaitlistFormValues>(emptyWaitlistForm);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const isEdit = !!entry;
  const isSubmitting = createEntry.isPending || updateEntry.isPending;
  const today = clinicTodayDateString(timezone);
  const presets = useMemo(() => waitlistPeriodPresets(schedule), [schedule]);

  useEffect(() => {
    if (!isOpen) return;
    setForm(entry ? waitlistEntryToForm(entry, presets) : emptyWaitlistForm(today));
    setGeneralError(null);
    setFieldErrors({});
  }, [entry, isOpen, presets, today]);

  const clientMessage = (code: WaitlistClientErrorCode): string => {
    switch (code) {
      case "patient_required":
        return t("waitlist.validation.patientRequired", "Choose a patient.");
      case "date_required":
        return t("waitlist.validation.dateRequired", "Choose a date.");
      case "date_past":
        return t("waitlist.validation.datePast", "The date cannot be in the past.");
      case "date_to_before_from":
        return t("waitlist.validation.dateToBeforeFrom", "The end date must be on or after the start date.");
      case "time_window_required":
        return t("waitlist.validation.timeWindowRequired", "Choose both a start and an end time.");
      case "time_order":
        return t("waitlist.validation.timeOrder", "The end time must be after the start time.");
      case "window_short":
        return t("waitlist.validation.windowShort", "The time window is shorter than the duration.");
      case "duration_required":
        return t("waitlist.validation.durationRequired", "Enter a duration, or choose a visit service.");
      case "duration_range":
        return t("waitlist.validation.durationRange", "Duration must be between 5 and 120 minutes.");
    }
  };

  const patch = (partial: Partial<WaitlistFormValues>) => {
    setForm((current) => ({ ...current, ...partial }));
  };

  const fieldLabels: Record<string, string> = {
    patient_id: t("waitlist.patient", "Patient"),
    preferred_doctor_id: t("waitlist.preferredDoctor", "Preferred doctor"),
    treatment_template_id: t("waitlist.treatment", "Treatment"),
    date_from: t("waitlist.dateFrom", "From date"),
    date_to: t("waitlist.dateTo", "To date"),
    time_from: t("waitlist.timeFrom", "From"),
    time_to: t("waitlist.timeTo", "To"),
    duration_minutes: t("waitlist.duration", "Duration (minutes)"),
    notes: t("waitlist.notes", "Notes"),
    status: t("common.status", "Status"),
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setGeneralError(null);

    const clientErrors = validateWaitlistForm(form, today, presets, entry?.date_from);
    const errorFields = Object.keys(clientErrors) as (keyof WaitlistClientErrors)[];
    if (errorFields.length > 0) {
      setFieldErrors(
        Object.fromEntries(
          errorFields.map((field) => [field, [clientMessage(clientErrors[field]!)]])
        )
      );
      return;
    }

    setFieldErrors({});

    try {
      if (entry) {
        await updateEntry.mutateAsync({
          id: entry.id,
          payload: mapWaitlistFormToUpdatePayload(form, presets, entry),
        });
        toast.success(t("waitlist.updateSuccess", "Waitlist entry updated"));
      } else {
        await createEntry.mutateAsync(mapWaitlistFormToPayload(form, presets));
        toast.success(t("waitlist.createSuccess", "Added to the waitlist"));
      }
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setGeneralError(err.message);
        if (err.errors) setFieldErrors(err.errors);
      } else {
        setGeneralError(t("waitlist.saveError", "Could not save the waitlist entry."));
      }
    }
  };

  const periodOptions: { value: WaitlistPeriod; label: string; hint?: string }[] = [
    ...(presets.morning
      ? [{
          value: "morning" as const,
          label: t("waitlist.periodMorning", "Morning"),
          hint: `${formatTimeAmPm(presets.morning.from, isArabic)}–${formatTimeAmPm(presets.morning.to, isArabic)}`,
        }]
      : []),
    ...(presets.evening
      ? [{
          value: "evening" as const,
          label: t("waitlist.periodEvening", "Evening"),
          hint: `${formatTimeAmPm(presets.evening.from, isArabic)}–${formatTimeAmPm(presets.evening.to, isArabic)}`,
        }]
      : []),
    { value: "any", label: t("waitlist.periodAny", "Any time") },
    { value: "custom", label: t("waitlist.periodCustom", "Custom") },
  ];

  // With a preset there are no time inputs, so window errors show under the period.
  const periodError =
    form.period === "custom" ? undefined : fieldErrors.time_to ?? fieldErrors.time_from;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      busy={isSubmitting}
      title={
        isEdit
          ? t("waitlist.editTitle", "Edit waitlist entry")
          : t("waitlist.createTitle", "Add to waitlist")
      }
      className="max-w-xl overflow-hidden p-0"
    >
      <form onSubmit={handleSubmit} noValidate className="flex h-full min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4 custom-scrollbar">
          <FormErrorAlert message={generalError} errors={fieldErrors} fieldLabels={fieldLabels} />

          <FormField label={t("waitlist.patient", "Patient")} required error={fieldErrors.patient_id}>
            <PatientSelect
              allowCreate={!isEdit}
              disabled={isEdit}
              value={form.patientId}
              onChange={(patientId) => patch({ patientId })}
              initialPatientName={entry?.patient.full_name}
            />
          </FormField>

          <FormField
            label={t("waitlist.preferredDoctor", "Preferred doctor")}
            error={fieldErrors.preferred_doctor_id}
            hint={t("waitlist.doctorAny", "Any doctor")}
          >
            <DoctorSelect
              value={form.preferredDoctorId}
              onChange={(preferredDoctorId) => patch({ preferredDoctorId })}
              placeholder={t("waitlist.doctorAny", "Any doctor")}
            />
          </FormField>

          <ServiceSelect
            kind="visit"
            value={form.treatmentTemplateId}
            autoSelectDefault={isOpen && !isEdit}
            error={fieldErrors.treatment_template_id}
            onChange={(treatmentTemplateId, service) => {
              setForm((current) => ({
                ...current,
                treatmentTemplateId,
                treatmentEstimatedMinutes: service?.estimated_duration_minutes ?? null,
                durationMinutes:
                  current.durationMinutes.trim() === "" && service
                    ? String(service.estimated_duration_minutes)
                    : current.durationMinutes,
              }));
            }}
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label={t("waitlist.dateFrom", "From date")} required error={fieldErrors.date_from}>
              <DateInput
                dir="ltr"
                min={isEdit ? undefined : today}
                aria-label={t("waitlist.dateFrom", "From date")}
                value={form.dateFrom}
                onChange={(dateFrom) => patch({ dateFrom })}
                className={inputClass}
              />
            </FormField>
            <FormField
              label={t("waitlist.dateTo", "To date")}
              error={fieldErrors.date_to}
              hint={t("waitlist.dateToHint", "Leave empty if there is no end date.")}
            >
              <DateInput
                dir="ltr"
                min={form.dateFrom || today}
                aria-label={t("waitlist.dateTo", "To date")}
                value={form.dateTo}
                onChange={(dateTo) => patch({ dateTo })}
                className={inputClass}
              />
            </FormField>
          </div>

          <FormField label={t("waitlist.period", "Preferred time")} error={periodError}>
            <div role="group" aria-label={t("waitlist.period", "Preferred time")} className="flex flex-wrap gap-2">
              {periodOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={form.period === option.value}
                  onClick={() => patch({ period: option.value })}
                  className={periodButtonClass(form.period === option.value)}
                >
                  {option.label}
                  {option.hint && (
                    <span dir="ltr" className="ms-1 text-xs opacity-80">
                      {option.hint}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </FormField>

          {form.period === "custom" && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField label={t("waitlist.timeFrom", "From")} required error={fieldErrors.time_from}>
                <TimeSelect
                  required
                  aria-label={t("waitlist.timeFrom", "From")}
                  value={form.timeFrom}
                  onChange={(timeFrom) => patch({ timeFrom })}
                  className={inputClass}
                />
              </FormField>
              <FormField label={t("waitlist.timeTo", "To")} required error={fieldErrors.time_to}>
                <TimeSelect
                  required
                  aria-label={t("waitlist.timeTo", "To")}
                  value={form.timeTo}
                  onChange={(timeTo) => patch({ timeTo })}
                  className={inputClass}
                />
              </FormField>
            </div>
          )}

          <FormField
            label={t("waitlist.duration", "Duration (minutes)")}
            required
            error={fieldErrors.duration_minutes}
            hint={t("waitlist.durationHint", "From 5 to 120 minutes.")}
          >
            <input
              type="number"
              dir="ltr"
              inputMode="numeric"
              min={WAITLIST_DURATION_MIN}
              max={WAITLIST_DURATION_MAX}
              step={1}
              aria-label={t("waitlist.duration", "Duration (minutes)")}
              value={form.durationMinutes}
              onChange={(event) => patch({ durationMinutes: event.target.value })}
              className={inputClass}
            />
          </FormField>

          <FormField label={t("waitlist.notes", "Notes")} error={fieldErrors.notes}>
            <textarea
              dir="auto"
              rows={3}
              value={form.notes}
              onChange={(event) => patch({ notes: event.target.value })}
              placeholder={t("waitlist.notesPlaceholder", "Anything the front desk should know")}
              className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 focus:border-brand-500 focus:outline-hidden dark:border-gray-800 dark:bg-gray-900 dark:text-white"
            />
          </FormField>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-3 border-t border-gray-100 px-6 py-4 dark:border-gray-800">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-200 disabled:opacity-60 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-600 disabled:opacity-60"
          >
            {isSubmitting && <ToothSpinner size={16} />}
            {isSubmitting ? t("common.saving", "Saving...") : t("common.save", "Save")}
          </button>
        </div>
      </form>
    </Modal>
  );
};
