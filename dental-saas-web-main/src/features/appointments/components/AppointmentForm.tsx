"use client";

import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import flatpickr from "flatpickr";
import { Arabic } from "flatpickr/dist/l10n/ar";
import "flatpickr/dist/flatpickr.css";
import { CLINIC_WEEK_START_JS_DAY } from "@/lib/dateUtils";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useAuth, useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { queryKeys } from "@/lib/query/queryKeys";
import { dateStringToWorkingDayName } from "@/lib/workingDay";
import { Appointment } from "@/types";
import { CreateAppointmentPayload, appointmentsApi } from "../api/appointmentsApi";
import { CalenderIcon, DocsIcon, PlusIcon, TimeIcon } from "@/icons";
import { DoctorSelect } from "./DoctorSelect";
import { PatientSelect } from "./PatientSelect";
import { ServiceSelect } from "@/features/treatments/components/ServiceSelect";
import { applyServiceDefaultsToAppointmentDraft } from "../utils/appointmentServiceDraft";
import { parseWholeUnitAmount, toWholeUnitAmount, wholeUnitMoneyInputProps } from "@/lib/wholeUnitMoneyInput";
import { useDoctorDayAppointments } from "../hooks/useDoctorDayAppointments";
import { useAppointmentTimeSync } from "../hooks/useAppointmentTimeSync";
import {
  buildScheduledAtIso,
  splitIsoToLocalDateAndTime,
  todayLocalDateString,
} from "../utils/localDayRange";
import { TimeSlotGrid } from "./TimeSlotGrid";
import { DurationChips } from "./DurationChips";
import { useClinicHours } from "@/features/clinic/hours/useClinicHours";

interface AppointmentFormProps {
    appointment?: Appointment | null;
}

function dateTimeFromSearchParams(
    timeParam: string | null,
    dateParam: string | null,
    scheduledAtParam: string | null
): { date: string; time: string } | null {
    if (scheduledAtParam) {
        const parts = splitIsoToLocalDateAndTime(scheduledAtParam);
        if (parts) {
            return parts;
        }
        const parsed = new Date(scheduledAtParam);
        if (!Number.isNaN(parsed.getTime())) {
            return splitIsoToLocalDateAndTime(parsed.toISOString());
        }
    }

    if (timeParam === null || timeParam === "") {
        return null;
    }

    const hour = Number.parseInt(timeParam, 10);
    if (!Number.isNaN(hour) && hour >= 0 && hour <= 23) {
        let base: Date;
        if (dateParam) {
            const parts = dateParam.split("-").map((p) => Number.parseInt(p, 10));
            if (parts.length === 3 && parts.every((n) => !Number.isNaN(n))) {
                base = new Date(parts[0], parts[1] - 1, parts[2]);
            } else {
                base = new Date();
            }
        } else {
            base = new Date();
        }
        base.setHours(hour, 0, 0, 0);
        return splitIsoToLocalDateAndTime(base.toISOString());
    }

    const asDate = new Date(timeParam);
    if (!Number.isNaN(asDate.getTime())) {
        return splitIsoToLocalDateAndTime(asDate.toISOString());
    }

    return null;
}

function defaultCreateDateTime(): { date: string; time: string } {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(10, 0, 0, 0);
    const split = splitIsoToLocalDateAndTime(tomorrow.toISOString());
    return split ?? { date: todayLocalDateString(), time: "10:00" };
}

export const AppointmentForm: React.FC<AppointmentFormProps> = ({ appointment }) => {
    const { t, locale, formatDate } = useLocale();
    const { toast } = useToast();
    const { user } = useAuth();
    const router = useRouter();
    const searchParams = useSearchParams();
    const queryClient = useQueryClient();
    const { boundsForDateString } = useClinicHours();

    const queryPatientId = searchParams.get("patient_id") || "";
    const queryDoctorId = searchParams.get("doctor_id") || "";
    const queryTime = searchParams.get("time");
    const queryDate = searchParams.get("date");
    const queryScheduledAt = searchParams.get("scheduled_at");

    const [patientId, setPatientId] = useState(queryPatientId);
    const [doctorId, setDoctorId] = useState("");
    const [date, setDate] = useState("");
    const dateRef = useRef(date);
    dateRef.current = date;
    const dateInputId = `appt-form-date-${useId().replace(/:/g, "")}`;
    const formId = `${dateInputId}-form`;
    const calendarHostRef = useRef<HTMLDivElement>(null);
    const [time, setTime] = useState("");
    const [editExtraTime, setEditExtraTime] = useState<string | null>(null);
    const [durationMinutes, setDurationMinutes] = useState(30);
    const [notes, setNotes] = useState("");
    const [serviceId, setServiceId] = useState("");
    const [fee, setFee] = useState<number>(0);

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [generalError, setGeneralError] = useState<string | null>(null);
    const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
    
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
            setNotes(appointment.notes || "");
            setFee(
              appointment.fee != null && appointment.fee !== ""
                ? Number(appointment.fee)
                : 0
            );
            setServiceId(appointment.service_id || appointment.service?.id || "");
        } else {
            setPatientId(queryPatientId);

            if (queryDoctorId) {
                setDoctorId(queryDoctorId);
            } else if (user?.role === "doctor" && user?.id) {
                setDoctorId(user.id);
            } else {
                setDoctorId("");
            }

            const fromCalendar = dateTimeFromSearchParams(queryTime, queryDate, queryScheduledAt);
            if (fromCalendar) {
                setDate(fromCalendar.date);
                setTime(fromCalendar.time);
                setEditExtraTime(null);
            } else {
                const defaults = defaultCreateDateTime();
                setDate(defaults.date);
                setTime(defaults.time);
                setEditExtraTime(null);
            }

            setDurationMinutes(30);
            setNotes("");
            setFee(0);
            setServiceId("");
        }
        setGeneralError(null);
        setFieldErrors({});
    }, [appointment, queryPatientId, queryDoctorId, queryTime, queryDate, queryScheduledAt, user]);

    const {
        bookedAppointments,
        isLoading: isLoadingSlots,
        isFetching: isFetchingSlots,
    } = useDoctorDayAppointments({
        doctorId,
        date,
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

    const workingDayForDoctors = useMemo(() => dateStringToWorkingDayName(date), [date]);
    const minDate = todayLocalDateString();
    const inputClass =
        "w-full h-11 px-3 py-2 text-sm rounded-[10px] border border-gray-200 bg-gray-50 dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:bg-white dark:focus:bg-gray-900 focus:outline-hidden";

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
            patient_treatment_ids: [],
        };

        setIsSubmitting(true);

        try {
            if (appointment) {
                await appointmentsApi.updateAppointment(appointment.id, payload);
                toast.success(t("appointments.updateSuccess", "Appointment updated successfully"));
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
            router.push("/calendar");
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

    useLayoutEffect(() => {
        const instance = flatpickr(`#${dateInputId}`, {
            dateFormat: "Y-m-d",
            inline: true,
            appendTo: calendarHostRef.current ?? undefined,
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

        return () => {
            if (!Array.isArray(instance)) instance.destroy();
        };
    }, [dateInputId, isEdit, locale, minDate]);

    useEffect(() => {
        const input = document.getElementById(dateInputId) as
            | (HTMLInputElement & { _flatpickr?: flatpickr.Instance })
            | null;
        const instance = input?._flatpickr;
        if (!instance) return;
        if ((date || "") !== instance.input.value) {
            instance.setDate(date || "", false);
        }
    }, [date, dateInputId]);

    const fieldLabels: Record<string, string> = {
        patient_id: t("appointments.patient", "Patient"),
        doctor_id: t("appointments.doctorId", "Doctor"),
        scheduled_at: t("appointments.scheduledAt", "Date & Time"),
        duration_minutes: t("appointments.durationMinutes", "Duration"),
        service_id: t("appointments.visitService", "Service"),
        fee: t("appointments.fee", "Fee"),
        notes: t("appointments.notes", "Appointment Notes"),
    };

    const isSelfDoctor = user?.role === "doctor" && user?.id === doctorId;
    const selectedDateLabel = date
        ? formatDate(new Date(`${date}T00:00:00`), { weekday: "long", day: "numeric", month: "long" })
        : "";
    const cardClass =
        "rounded-md border border-gray-200 bg-white p-5 shadow-theme-xs dark:border-gray-800 dark:bg-gray-900";
    const cardTitleClass = "flex items-center gap-2 text-base font-semibold text-gray-800 dark:text-white";
    const scheduleError = Array.isArray(fieldErrors.scheduled_at)
        ? fieldErrors.scheduled_at[0]
        : fieldErrors.scheduled_at;

    return (
        <div className="space-y-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 mb-1">
                        <button
                            type="button"
                            onClick={() => router.push("/calendar")}
                            className="hover:text-brand-500 transition-colors"
                        >
                            {t("nav.appointments", "Appointments")}
                        </button>
                        <span>/</span>
                        <span className="text-gray-700 dark:text-gray-200">
                            {isEdit
                                ? t("appointments.editTitle", "Edit Appointment")
                                : t("appointments.createTitle", "Schedule New Appointment")}
                        </span>
                    </div>
                    <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
                        {isEdit
                            ? t("appointments.editTitle", "Edit Appointment")
                            : t("appointments.createTitle", "Schedule New Appointment")}
                    </h1>
                    <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                        {isEdit
                            ? t("appointments.editSubtitle", "Update appointment timing, assigned doctor, and clinical notes.")
                            : t("appointments.createSubtitle", "Select a patient, assign a doctor, and schedule date and time.")}
                    </p>
                </div>

                <div className="flex items-center gap-3">
                    <button
                        type="button"
                        onClick={() => router.push("/calendar")}
                        disabled={isSubmitting}
                        className="h-11 px-5 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-full hover:bg-gray-50 dark:bg-gray-900 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800 transition-colors"
                    >
                        {t("common.cancel", "Cancel")}
                    </button>
                    <button
                        type="submit"
                        form={formId}
                        disabled={isSubmitting || !time}
                        className="inline-flex items-center gap-2 h-11 px-6 text-sm font-medium text-white bg-brand-500 rounded-full hover:bg-brand-600 disabled:opacity-50 shadow-theme-xs transition-colors"
                    >
                        {isSubmitting && <ToothSpinner size={16} color="#ffffff" />}
                        <CalenderIcon className="w-6 h-6 fill-current" />
                        <span>
                            {isEdit
                                ? t("common.saveChanges", "Save Changes")
                                : t("appointments.createButton", "Schedule Appointment")}
                        </span>
                    </button>
                </div>
            </div>

            <FormErrorAlert message={generalError} errors={fieldErrors} fieldLabels={fieldLabels} />

            <form
                id={formId}
                onSubmit={handleSubmit}
                className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,62fr)_minmax(0,38fr)] lg:items-start"
            >
                <section className={cardClass}>
                    <h2 className={`${cardTitleClass} mb-5`}>
                        <DocsIcon className="size-6 text-brand-500 dark:text-brand-400" />
                        {t("appointments.detailTitle", "Appointment Details")}
                    </h2>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-4">
                        <FormField
                            label={t("appointments.patient", "Patient")}
                            required
                            error={fieldErrors.patient_id}
                            labelAction={
                                <Link
                                    href="/patients/new"
                                    className="text-xs text-brand-500 hover:text-brand-600 font-medium hover:underline inline-flex items-center gap-0.5 dark:text-brand-400"
                                >
                                    <PlusIcon className="w-2.5 h-2.5 fill-current" />
                                    {t("patients.registerButton", "Register New Patient")}
                                </Link>
                            }
                        >
                            <PatientSelect
                                value={patientId}
                                onChange={(id) => setPatientId(id)}
                                required
                                initialPatientName={appointment?.patient?.name}
                            />
                        </FormField>

                        <FormField
                            label={t("appointments.doctorId", "Doctor")}
                            required
                            error={fieldErrors.doctor_id}
                            hint={isSelfDoctor ? t("appointments.prefilledAsYou", "Pre-filled with your Doctor account") : undefined}
                        >
                            <DoctorSelect
                                value={doctorId}
                                onChange={(id) => setDoctorId(id)}
                                required
                                workingDay={workingDayForDoctors}
                                onAssignToMe={user?.role === "doctor" && user?.id ? () => setDoctorId(user.id) : undefined}
                                isAssignedToMe={isSelfDoctor}
                            />
                        </FormField>

                        <ServiceSelect
                            kind="visit"
                            enableQuickAdd
                            quickAddInLabel
                            required
                            autoSelectDefault={!appointment}
                            value={serviceId}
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

                        <FormField label={t("appointments.fee", "Fee")} error={fieldErrors.fee}>
                            <input
                                {...wholeUnitMoneyInputProps}
                                value={fee}
                                onChange={(e) => setFee(parseWholeUnitAmount(e.target.value))}
                                className={inputClass}
                            />
                        </FormField>

                        <FormField
                            label={t("appointments.notes", "Appointment Notes")}
                            error={fieldErrors.notes}
                            className="sm:col-span-2"
                        >
                            <textarea
                                rows={4}
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                placeholder={t(
                                    "appointments.notesPlaceholder",
                                    "Reason for visit, observed symptoms, procedure planned, or instructions..."
                                )}
                                className="w-full px-3 py-2 text-sm rounded-[10px] border border-gray-200 bg-gray-50 dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:bg-white dark:focus:bg-gray-900 focus:outline-hidden resize-none"
                            />
                        </FormField>
                    </div>
                </section>

                <div className="space-y-5">
                    <section className={cardClass}>
                        <h2 className={`${cardTitleClass} mb-3`}>
                            <CalenderIcon className="size-6 fill-current text-brand-500 dark:text-brand-400" />
                            {t("appointments.selectDateCard", "Select Date")}
                        </h2>
                        <input
                            id={dateInputId}
                            required
                            onChange={(e) => setDate(e.target.value)}
                            aria-label={t("appointments.appointmentDate", "Date")}
                            className="hidden"
                        />
                        <div ref={calendarHostRef} className="appt-inline-calendar" />
                    </section>

                    <section className={cardClass}>
                        <div className="mb-4 flex items-center justify-between gap-2">
                            <h2 className={cardTitleClass}>
                                <TimeIcon className="size-5 text-brand-500" />
                                {t("appointments.availableSlotsCard", "Available Time Slots")}
                            </h2>
                            {selectedDateLabel && (
                                <span className="text-xs text-gray-500 dark:text-gray-400">{selectedDateLabel}</span>
                            )}
                        </div>

                        <FormField
                            label={t("appointments.durationMinutes", "Duration (Minutes)")}
                            required
                            error={fieldErrors.duration_minutes}
                            className="mb-4"
                        >
                            <DurationChips value={durationMinutes} onChange={setDurationMinutes} />
                        </FormField>

                        <TimeSlotGrid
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
                        {scheduleError && (
                            <p className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-400">{scheduleError}</p>
                        )}
                    </section>
                </div>
            </form>
        </div>
    );
};
