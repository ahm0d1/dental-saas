"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ANCHORED_POPUP_Z_INDEX, anchoredPopupStyle, useAnchoredPopup } from "@/components/common/useAnchoredPopup";
import { useQueryClient } from "@tanstack/react-query";
import { ErrorState } from "@/components/common/ErrorState";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useDoctorAvailability } from "@/features/doctors/hooks/useDoctorAvailability";
import { useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { formatTime } from "@/lib/i18n/formatters";
import { Appointment, DoctorAvailability } from "@/types";
import { appointmentsApi } from "../api/appointmentsApi";
import {
  buildCheckInStatusPayload,
  canConfirmCheckIn,
  canConfirmReassignDoctor,
  resolveInitialDoctorSelection,
  sortDoctorsForCheckIn,
} from "../utils/checkInDoctorUtils";
import { invalidateAfterCheckIn } from "../utils/invalidateAfterCheckIn";

export type CheckInDoctorPickerMode = "check_in" | "reassign";

export interface CheckInDoctorPickerProps {
  isOpen: boolean;
  onClose: () => void;
  appointment: Appointment | null;
  mode?: CheckInDoctorPickerMode;
  onSuccess?: () => void;
  anchorEl?: HTMLElement | null;
}

function checkInErrorMessage(err: unknown, t: (key: string, fallback: string) => string): string {
  if (err instanceof ApiError) {
    return err.getDisplayMessage() || err.message;
  }
  return t("appointments.patientArrivedError", "Could not mark patient as arrived");
}

function doctorStatusDot(doctor: DoctorAvailability): { className: string; label: string } {
  if (doctor.in_visit) {
    return { className: "bg-amber-500", label: "in_visit" };
  }
  if (doctor.state === "free") {
    return { className: "bg-emerald-500", label: "free" };
  }
  return { className: "bg-amber-500", label: "busy" };
}

export const CheckInDoctorPicker: React.FC<CheckInDoctorPickerProps> = ({
  isOpen,
  onClose,
  appointment,
  mode = "check_in",
  onSuccess,
  anchorEl,
}) => {
  const isReassign = mode === "reassign";
  const { t, locale } = useLocale();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [mounted, setMounted] = useState(false);
  const anchorRef = useRef<HTMLElement | null>(null);
  anchorRef.current = anchorEl ?? null;
  const popupRef = useRef<HTMLDivElement>(null);
  const placement = useAnchoredPopup({
    open: isOpen && Boolean(appointment),
    triggerRef: anchorRef,
    popupRef,
    onClose,
    width: 320,
    closeOnTab: false,
    swallowOutsideClick: true,
  });

  const {
    data: availability = [],
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useDoctorAvailability({ enabled: isOpen });

  const sortedDoctors = useMemo(() => sortDoctorsForCheckIn(availability), [availability]);

  const [selectedDoctorId, setSelectedDoctorId] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen || !appointment) {
      return;
    }
    setSelectedDoctorId(resolveInitialDoctorSelection(sortedDoctors, appointment.doctor_id));
  }, [isOpen, appointment, sortedDoctors]);

  if (!isOpen || !appointment || !mounted) {
    return null;
  }

  const canConfirm = isReassign
    ? canConfirmReassignDoctor(appointment.doctor_id, selectedDoctorId)
    : canConfirmCheckIn(selectedDoctorId);

  const confirmDisabled = isSubmitting || !canConfirm || isLoading || isFetching;

  const handleConfirm = async () => {
    if (confirmDisabled) {
      return;
    }

    setIsSubmitting(true);
    try {
      const previousDoctorId = appointment.doctor_id;
      const payload = buildCheckInStatusPayload(appointment.doctor_id, selectedDoctorId);
      await appointmentsApi.updateAppointmentStatus(appointment.id, payload);
      const nextDoctorId = payload.doctor_id ?? selectedDoctorId;
      const doctorIds =
        isReassign && previousDoctorId && nextDoctorId && previousDoctorId !== nextDoctorId
          ? [previousDoctorId, nextDoctorId]
          : [nextDoctorId ?? previousDoctorId].filter(Boolean);
      await invalidateAfterCheckIn(queryClient, { doctorIds });
      if (isReassign) {
        toast.success(t("appointments.changeDoctorSuccess", "Doctor updated"));
      } else {
        const selected = sortedDoctors.find((d) => d.id === selectedDoctorId);
        const name = selected?.name ?? appointment.doctor?.name ?? "";
        toast.success(
          t("appointments.checkedInWithDoctor", "Checked in with Dr {name}").replace(
            "{name}",
            name,
          ),
        );
      }
      onSuccess?.();
      onClose();
    } catch (err) {
      toast.error(checkInErrorMessage(err, t));
    } finally {
      setIsSubmitting(false);
    }
  };

  const listErrorMessage =
    error instanceof ApiError
      ? error.getDisplayMessage() || error.message
      : t("appointments.checkInDoctorsLoadError", "Could not load doctor availability.");

  const title = isReassign
    ? t("appointments.changeDoctorTitle", "Change assigned doctor")
    : t("appointments.checkInSelectDoctor", "Select doctor for check-in");

  const confirmLabel = isReassign
    ? t("appointments.changeDoctorConfirm", "Confirm change")
    : t("appointments.checkInConfirm", "Confirm check-in");

  const panel = (
    <>
      <div
        className="print:hidden fixed inset-0 bg-transparent"
        style={{ zIndex: ANCHORED_POPUP_Z_INDEX - 1 }}
        aria-hidden
        onClick={onClose}
      />
      <div
        ref={popupRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-anchored-popup=""
        className="print:hidden flex w-[min(20rem,calc(100vw-1rem))] max-h-[min(24rem,70vh)] flex-col rounded-xl border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-900"
        style={
          placement
            ? { ...anchoredPopupStyle(placement), maxHeight: "min(24rem, 70vh)" }
            : {
                position: "fixed",
                zIndex: ANCHORED_POPUP_Z_INDEX,
                top: "50%",
                left: "50%",
                width: 320,
                transform: "translate(-50%, -50%)",
              }
        }
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-gray-100 dark:border-gray-800 px-3 py-2.5">
          <p className="text-sm font-semibold text-gray-900 dark:text-white">{title}</p>
        </div>

        <div className="flex-1 overflow-y-auto px-2 py-2 min-h-0">
          {isLoading ? (
            <div className="space-y-2 py-2" aria-busy="true">
              {[0, 1, 2].map((key) => (
                <div
                  key={key}
                  className="h-12 rounded-lg bg-gray-100 dark:bg-gray-800 animate-pulse"
                />
              ))}
            </div>
          ) : isError ? (
            <ErrorState
              message={listErrorMessage}
              onRetry={() => {
                void refetch();
              }}
            />
          ) : sortedDoctors.length === 0 ? (
            <p className="text-sm text-center text-gray-500 dark:text-gray-400 py-6">
              {t("appointments.checkInNoActiveDoctors", "No active doctors")}
            </p>
          ) : (
            <div
              role="radiogroup"
              aria-label={title}
              className="space-y-1"
            >
              {sortedDoctors.map((doctor) => {
                const isSelected = doctor.id === selectedDoctorId;
                const dot = doctorStatusDot(doctor);
                const nextBookingLabel = doctor.next_booking_at
                  ? formatTime(doctor.next_booking_at, locale)
                  : null;

                return (
                  <button
                    key={doctor.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => setSelectedDoctorId(doctor.id)}
                    className={`w-full text-start rounded-lg border px-2.5 py-2 transition-colors ${
                      isSelected
                        ? "border-brand-500 bg-brand-50/80 dark:bg-brand-950/30"
                        : "border-transparent hover:bg-gray-50 dark:hover:bg-gray-800/80"
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <span
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${dot.className}`}
                        aria-hidden
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                          {doctor.name}
                        </p>
                        <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                          {doctor.waiting_count > 0 && (
                            <span>
                              {t("appointments.checkInWaitingCount", "{count} waiting").replace(
                                "{count}",
                                String(doctor.waiting_count),
                              )}
                            </span>
                          )}
                          {nextBookingLabel && (
                            <span>
                              {t("appointments.checkInNextBooking", "Next: {time}").replace(
                                "{time}",
                                nextBookingLabel,
                              )}
                            </span>
                          )}
                          {doctor.works_today === false && (
                            <span className="text-gray-400 dark:text-gray-500">
                              {t("appointments.checkInNotWorkingToday", "Not working today")}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-gray-100 dark:border-gray-800 px-3 py-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-3 py-1.5 text-xs font-medium text-gray-700 rounded-lg hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <button
            type="button"
            onClick={() => {
              void handleConfirm();
            }}
            disabled={confirmDisabled}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-50"
          >
            {isSubmitting && <ToothSpinner size={14} color="#ffffff" />}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </>
  );

  return createPortal(panel, document.body);
};
