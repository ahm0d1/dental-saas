"use client";

import React, { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useEnumLabels, useLocale, useToast } from "@/hooks";
import { whatsappCancelToast } from "@/features/clinic/whatsapp/labels";
import { ApiError } from "@/lib/api";
import { Appointment, AppointmentStatus } from "@/types";
import { appointmentsApi } from "../api/appointmentsApi";
import { DoctorSelect } from "./DoctorSelect";
import { showWaitlistRequeuePrompt } from "@/features/waitlist/store/requeuePrompt";
import { showWaitlistMatchesForSlot } from "@/features/waitlist/store/freedSlotPrompt";
import { freedSlotFromAppointment } from "@/features/waitlist/utils/freedSlot";
import { useClinicHours } from "@/features/clinic/hours/useClinicHours";

interface AppointmentStatusModalProps {
    isOpen: boolean;
    onClose: () => void;
    appointment: Appointment | null;
    onSuccess: () => void;
}

export const AppointmentStatusModal: React.FC<AppointmentStatusModalProps> = ({
    isOpen,
    onClose,
    appointment,
    onSuccess,
}) => {
    const { t } = useLocale();
    const { toast } = useToast();
    const { getOptions } = useEnumLabels();
    const { timezone } = useClinicHours();

    const statusOptions = getOptions("appointmentStatus", [
        "scheduled",
        "checked_in",
        "in_progress",
        "completed",
        "cancelled",
        "no_show",
    ] as const);

    const [status, setStatus] = useState<AppointmentStatus>("scheduled");
    const [doctorId, setDoctorId] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [generalError, setGeneralError] = useState<string | null>(null);

    useEffect(() => {
        if (appointment) {
            setStatus(appointment.status || "scheduled");
            setDoctorId(appointment.doctor_id || "");
        }
        setGeneralError(null);
    }, [appointment, isOpen]);

    if (!isOpen || !appointment) return null;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setGeneralError(null);
        setIsSubmitting(true);

        try {
            const updated = await appointmentsApi.updateAppointmentStatus(appointment.id, {
                status,
                doctor_id: doctorId.trim() || undefined,
            });
            if (status === "cancelled" && appointment.source === "portal") {
                const detail = await appointmentsApi.getAppointment(appointment.id);
                const message = detail.whatsapp?.find((row) => row.type === "cancellation" || row.type === "rejection");
                toast.success(whatsappCancelToast(t, message?.status, message?.skip_reason));
            } else {
                toast.success(t("appointments.statusSuccess", "Appointment status updated"));
            }
            showWaitlistRequeuePrompt(updated?.requeued_waitlist_entry);
            if (status === "cancelled" || status === "no_show") {
                showWaitlistMatchesForSlot(
                    freedSlotFromAppointment(appointment, timezone, doctorId.trim() || appointment.doctor_id)
                );
            }
            onSuccess();
            onClose();
        } catch (err) {
            if (err instanceof ApiError) {
                setGeneralError(err.message);
            } else {
                setGeneralError(t("appointments.statusUpdateFailed", "Could not update appointment status."));
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={onClose} className="max-w-md p-6">
            <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 pb-4 mb-4">
                <h3 className="text-lg font-semibold text-gray-800 dark:text-white">
                    {t("appointments.changeStatusTitle", "Update Appointment Status")}
                </h3>
            </div>

            <FormErrorAlert message={generalError} />

            <form onSubmit={handleSubmit} className="space-y-4">
                <FormField label={t("common.status", "Status")} required>
                    <select
                        value={status}
                        onChange={(e) => setStatus(e.target.value as AppointmentStatus)}
                        className="w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
                    >
                        {statusOptions.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                                {opt.label}
                            </option>
                        ))}
                    </select>
                </FormField>

                <FormField
                    label={t("appointments.reassignDoctor", "Reassign Doctor (Optional)")}
                    hint={t("appointments.doctorHint", "Select the treating doctor for this appointment")}
                >
                    <DoctorSelect
                        onChange={(id) => setDoctorId(id)}
                        required={false}
                        value={doctorId}
                    />
                </FormField>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-100 dark:border-gray-800">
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
                        disabled={isSubmitting}
                        className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg hover:bg-brand-600 disabled:opacity-50 shadow-theme-xs transition-colors"
                    >
                        {isSubmitting && <ToothSpinner size={16} color="#ffffff" />}
                        <span>{t("appointments.changeStatus", "Update Status")}</span>
                    </button>
                </div>
            </form>
        </Modal>
    );
};
