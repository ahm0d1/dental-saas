"use client";

import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import flatpickr from "flatpickr";
import { Arabic } from "flatpickr/dist/l10n/ar";
import "flatpickr/dist/flatpickr.css";
import { CLINIC_WEEK_START_JS_DAY } from "@/lib/dateUtils";
import { dateStringToWorkingDayName } from "@/lib/workingDay";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { queryKeys } from "@/lib/query/queryKeys";
import { Appointment } from "@/types";
import { CreateAppointmentPayload, appointmentsApi } from "../api/appointmentsApi";
import { CalenderIcon } from "@/icons";
import { DoctorSelect } from "./DoctorSelect";
import { PatientSelect } from "./PatientSelect";
import { ServiceSelect } from "@/features/treatments/components/ServiceSelect";
import { applyServiceDefaultsToAppointmentDraft } from "../utils/appointmentServiceDraft";
import { wasRescheduled } from "../utils/wasRescheduled";
import { showWaitlistMatchesForSlot } from "@/features/waitlist/store/freedSlotPrompt";
import { freedSlotFromAppointment } from "@/features/waitlist/utils/freedSlot";
import { parseWholeUnitAmount, toWholeUnitAmount, wholeUnitMoneyInputProps } from "@/lib/wholeUnitMoneyInput";
import { useDoctorDayAppointments } from "../hooks/useDoctorDayAppointments";
import { useAppointmentTimeSync } from "../hooks/useAppointmentTimeSync";
import {
  buildScheduledAtIso,
  splitIsoToLocalDateAndTime,
  todayLocalDateString,
} from "../utils/localDayRange";
import { TimeSlotPicker } from "./TimeSlotPicker";
import { useClinicHours } from "@/features/clinic/hours/useClinicHours";

interface AppointmentFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  appointment?: Appointment | null;
  initialPatientId?: string | null;
  initialScheduledAt?: string | null;
  initialDoctorId?: string | null;
  onSuccess: () => void;
}

const EMPTY_TREATMENT_IDS: string[] = [];

function defaultCreateDateTime(): { date: string; time: string } {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(10, 0, 0, 0);
  const split = splitIsoToLocalDateAndTime(tomorrow.toISOString());
  return split ?? { date: todayLocalDateString(), time: "10:00" };
}

export const AppointmentFormModal: React.FC<AppointmentFormModalProps> = ({
  isOpen,
  onClose,
  appointment,
  initialPatientId,
  initialScheduledAt,
  initialDoctorId,
  onSuccess,
}) => {
  const { t, locale } = useLocale();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { boundsForDateString, timezone } = useClinicHours();
  const [patientId, setPatientId] = useState("");
  const [doctorId, setDoctorId] = useState("");
  const [date, setDate] = useState("");
  const dateRef = useRef(date);
  dateRef.current = date;
  const dateInputId = `appt-date-${useId().replace(/:/g, "")}`;
  // The panel renders its body a render after opening, so the calendar attaches when the input mounts.
  const [dateInput, setDateInput] = useState<HTMLInputElement | null>(null);
  const [time, setTime] = useState("");
  const [editExtraTime, setEditExtraTime] = useState<string | null>(null);
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [fee, setFee] = useState<number>(0);
  const [serviceId, setServiceId] = useState("");
  const [notes, setNotes] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [dayNotice, setDayNotice] = useState<string | null>(null);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (!isOpen || !patientId || !date) {
      setDayNotice(null);
      return;
    }
    let cancelled = false;
    appointmentsApi
      .sameDayNotice(patientId, date, appointment?.id)
      .then((times) => {
        if (!cancelled) {
          setDayNotice(times.length > 0 ? times.join(", ") : null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDayNotice(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, patientId, date, appointment?.id]);

  useEffect(() => {
    if (appointment) {
      setPatientId(appointment.patient_id || "");
      setDoctorId(appointment.doctor_id || "");
      if (appointment.scheduled_at) {
        const parts = splitIsoToLocalDateAndTime(appointment.scheduled_at);
        if (parts) {
          setDate(parts.date);
          setTime(parts.time);
          setEditExtraTime(parts.time);
        } else {
          setDate("");
          setTime("");
          setEditExtraTime(null);
        }
      } else {
        setDate("");
        setTime("");
        setEditExtraTime(null);
      }
      setDurationMinutes(appointment.duration_minutes || 30);
      setFee(
        appointment.fee != null && appointment.fee !== ""
          ? Number(appointment.fee)
          : 0
      );
      setServiceId(appointment.service_id || appointment.service?.id || "");
      setNotes(appointment.notes || "");
    } else {
      setPatientId(initialPatientId || "");
      setDoctorId(initialDoctorId || "");
      if (initialScheduledAt) {
        const parts = splitIsoToLocalDateAndTime(initialScheduledAt);
        if (parts) {
          setDate(parts.date);
          setTime(parts.time);
          setEditExtraTime(null);
        } else {
          const defaults = defaultCreateDateTime();
          setDate(defaults.date);
          setTime(defaults.time);
          setEditExtraTime(null);
        }
      } else {
        const defaults = defaultCreateDateTime();
        setDate(defaults.date);
        setTime(defaults.time);
        setEditExtraTime(null);
      }
      setDurationMinutes(30);
      setFee(0);
      setServiceId("");
      setNotes("");
    }
    setGeneralError(null);
    setFieldErrors({});
  }, [appointment, initialPatientId, initialScheduledAt, initialDoctorId, isOpen]);

  const {
    bookedAppointments,
    isLoading: isLoadingSlots,
    isFetching: isFetchingSlots,
  } = useDoctorDayAppointments({
    doctorId,
    date,
    enabled: isOpen,
    excludeAppointmentId: appointment?.id,
  });

  const hoursBounds = useMemo(
    () => (date ? boundsForDateString(date) : undefined),
    [boundsForDateString, date]
  );

  const slotsReady = Boolean(doctorId && date);
  useAppointmentTimeSync(
    date,
    time,
    setTime,
    durationMinutes,
    bookedAppointments,
    appointment ? editExtraTime : null,
    slotsReady && !isLoadingSlots,
    hoursBounds
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError(null);
    setFieldErrors({});

    const payload: CreateAppointmentPayload = {
      patient_id: patientId,
      doctor_id: doctorId.trim(),
      scheduled_at: date && time ? buildScheduledAtIso(date, time) : "",
      duration_minutes: Number(durationMinutes),
      service_id: serviceId || null,
      fee: toWholeUnitAmount(fee),
      notes: notes.trim() || null,
      patient_treatment_ids: EMPTY_TREATMENT_IDS,
    };

    setIsSubmitting(true);

    try {
      if (appointment) {
        const updated = await appointmentsApi.updateAppointment(appointment.id, payload);
        toast.success(t("appointments.updateSuccess", "Appointment updated successfully"));
        // Moving an appointment frees its old slot: offer it to the waitlist.
        if (wasRescheduled(appointment, updated)) {
          showWaitlistMatchesForSlot(freedSlotFromAppointment(appointment, timezone));
        }
      } else {
        await appointmentsApi.createAppointment(payload);
        toast.success(t("appointments.createSuccess", "Appointment scheduled successfully"));
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.appointments.all });
      if (doctorId && date) {
        await queryClient.invalidateQueries({
          queryKey: queryKeys.appointments.doctorDay(doctorId, date),
        });
      }
      onSuccess();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setGeneralError(err.message);
        if (err.errors) {
          setFieldErrors(err.errors);
          if (err.errors.scheduled_at && doctorId && date) {
            await queryClient.invalidateQueries({
              queryKey: queryKeys.appointments.doctorDay(doctorId, date),
            });
          }
        }
      } else {
        setGeneralError(t("common.unexpectedError", "An unexpected error occurred. Please try again."));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const isEdit = !!appointment;

  const workingDayForDoctors = useMemo(() => dateStringToWorkingDayName(date), [date]);

  const minDate = todayLocalDateString();
  const inputClass =
    "w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden";

  useLayoutEffect(() => {
    if (!dateInput) return;
    const instance = flatpickr(dateInput, {
      dateFormat: "Y-m-d",
      defaultDate: dateRef.current || undefined,
      ...(isEdit ? {} : { minDate }),
      allowInput: false,
      disableMobile: true,
      locale:
        locale === "ar"
          ? { ...Arabic, firstDayOfWeek: CLINIC_WEEK_START_JS_DAY }
          : { firstDayOfWeek: CLINIC_WEEK_START_JS_DAY },
      onChange: (_dates, dateStr) => setDate(dateStr),
    });

    return () => instance.destroy();
  }, [dateInput, isEdit, locale, minDate]);

  useEffect(() => {
    const instance = (dateInput as (HTMLInputElement & { _flatpickr?: flatpickr.Instance }) | null)
      ?._flatpickr;
    if (!instance) return;
    if ((date || "") !== instance.input.value) {
      instance.setDate(date || "", false);
    }
  }, [date, dateInput]);

  const fieldLabels: Record<string, string> = {
    patient_id: t("appointments.patient", "Patient"),
    doctor_id: t("appointments.doctorId", "Doctor"),
    scheduled_at: t("appointments.scheduledAt", "Date & Time"),
    duration_minutes: t("appointments.durationMinutes", "Duration"),
    service_id: t("appointments.visitService", "Service"),
    fee: t("appointments.fee", "Fee"),
    notes: t("appointments.notes", "Appointment Notes"),
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      busy={isSubmitting}
      title={
        isEdit
          ? t("appointments.editTitle", "Edit Appointment")
          : t("appointments.createTitle", "Schedule New Appointment")
      }
      className="max-w-xl overflow-hidden p-0"
    >
      <form
        onSubmit={handleSubmit}
        className="flex h-full min-h-0 flex-1 flex-col"
      >
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4 custom-scrollbar">
          <FormErrorAlert message={generalError} errors={fieldErrors} fieldLabels={fieldLabels} />
        <FormField label={t("appointments.patient", "Patient")} required error={fieldErrors.patient_id}>
          <PatientSelect
            allowCreate
            value={patientId}
            onChange={(id) => setPatientId(id)}
            required
            disabled={!!initialPatientId}
            initialPatientName={appointment?.patient?.name}
          />
        </FormField>
        {dayNotice ? (
          <p className="text-sm text-amber-700 dark:text-amber-300">
            {t("appointments.sameDayWarning", "This patient already has an appointment today at")} {dayNotice}
          </p>
        ) : null}

        <FormField
          label={t("appointments.doctorId", "Doctor")}
          required
          error={fieldErrors.doctor_id}
          hint={t("appointments.doctorHint", "Select the treating doctor for this appointment")}
        >
          <DoctorSelect
            value={doctorId}
            onChange={(id) => setDoctorId(id)}
            required
            workingDay={workingDayForDoctors}
          />
        </FormField>

        <ServiceSelect
          kind="visit"
          value={serviceId}
          enableQuickAdd
          required
          autoSelectDefault={isOpen && !appointment}
          error={fieldErrors.service_id}
          onChange={(id, service) => {
            setServiceId(id);
            if (service) {
              const next = applyServiceDefaultsToAppointmentDraft(service);
              setDurationMinutes(next.duration_minutes);
              setFee(next.fee);
            }
          }}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField
            label={t("appointments.appointmentDate", "Date")}
            required
            error={fieldErrors.scheduled_at}
          >
            <div className="relative">
              <input
                ref={setDateInput}
                id={dateInputId}
                required
                onChange={(e) => setDate(e.target.value)}
                className={`${inputClass} cursor-pointer pe-10`}
              />
              <span className="pointer-events-none absolute inset-y-0 end-2 flex items-center text-gray-400 dark:text-gray-500">
                <CalenderIcon className="size-6" />
              </span>
            </div>
          </FormField>

          <FormField
            label={t("appointments.appointmentTime", "Time")}
            required
            error={fieldErrors.scheduled_at}
          >
            <TimeSlotPicker
              date={date}
              value={time}
              onChange={setTime}
              durationMinutes={durationMinutes}
              bookedAppointments={bookedAppointments}
              disabled={!slotsReady}
              isLoading={slotsReady && (isLoadingSlots || isFetchingSlots)}
              extraSlotTime={appointment ? editExtraTime : null}
              hoursBounds={hoursBounds}
            />
          </FormField>

          <FormField
            label={t("appointments.durationMinutes", "Duration (Minutes)")}
            required
            error={fieldErrors.duration_minutes}
            className="sm:col-span-2"
          >
            <input
              type="number"
              required
              min={1}
              max={480}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
              className={inputClass}
            />
          </FormField>
        </div>

        <FormField label={t("appointments.fee", "Fee")} error={fieldErrors.fee}>
          <input
            {...wholeUnitMoneyInputProps}
            value={fee}
            onChange={(e) => setFee(parseWholeUnitAmount(e.target.value))}
            className="w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white"
          />
        </FormField>

        <FormField label={t("appointments.notes", "Appointment Notes")} error={fieldErrors.notes}>
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t("appointments.notesPlaceholder", "Reason for visit, symptoms, or instructions...")}
            className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
          />
        </FormField>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-3 border-t border-gray-100 bg-surface px-6 py-4 dark:border-gray-800 dark:bg-gray-900">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700 transition-colors"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <button
            type="submit"
            disabled={isSubmitting || !time}
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 disabled:opacity-50 shadow-theme-xs transition-colors"
          >
            {isSubmitting && <ToothSpinner size={16} color="#ffffff" />}
            <span>
              {isEdit ? t("common.saveChanges", "Save Changes") : t("appointments.createButton", "Schedule Appointment")}
            </span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
