"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import { anchoredPopupStyle, useAnchoredPopup } from "@/components/common/useAnchoredPopup";
import { useAuth, useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { Appointment } from "@/types";
import { appointmentsApi } from "../api/appointmentsApi";
import { canUserCheckInAppointment } from "../utils/checkInDoctorUtils";
import { invalidateAfterCheckIn } from "../utils/invalidateAfterCheckIn";
import { CheckInDoctorPicker } from "./CheckInDoctorPicker";
import ToothSpinner from "@/components/common/ToothSpinner";

interface PatientArrivedButtonProps {
  appointment: Appointment;
  onSuccess?: () => void;
  className?: string;
  size?: "sm" | "md";
}

function checkInErrorMessage(err: unknown, t: (key: string, fallback: string) => string): string {
  if (err instanceof ApiError) {
    return err.getDisplayMessage() || err.message;
  }
  return t("appointments.patientArrivedError", "Could not mark patient as arrived");
}

export const PatientArrivedButton: React.FC<PatientArrivedButtonProps> = ({
  appointment,
  onSuccess,
  className = "",
  size = "sm",
}) => {
  const { user } = useAuth();
  const { t } = useLocale();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const splitRef = useRef<HTMLDivElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const menuPopupRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuPlacement = useAnchoredPopup({
    open: menuOpen,
    triggerRef: menuTriggerRef,
    rootRef: splitRef,
    popupRef: menuPopupRef,
    onClose: () => setMenuOpen(false),
    align: "end",
    width: 192,
    swallowOutsideClick: true,
  });
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerMode, setPickerMode] = useState<"check_in" | "reassign">("check_in");
  const [pickerAppointment, setPickerAppointment] = useState<Appointment>(appointment);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setPickerAppointment(appointment);
  }, [appointment]);

  const openPicker = useCallback((mode: "check_in" | "reassign", appt: Appointment) => {
    setPickerMode(mode);
    setPickerAppointment(appt);
    setPickerOpen(true);
    setMenuOpen(false);
  }, []);

  const showCheckedInToast = useCallback(
    (appt: Appointment) => {
      const doctorName = appt.doctor?.name ?? appt.doctor_id;
      toast.success(
        t("appointments.checkedInWithDoctor", "Checked in with Dr {name}").replace(
          "{name}",
          String(doctorName),
        ),
        {
          durationMs: 8000,
          action: {
            label: t("appointments.toastChangeDoctor", "Change"),
            onClick: () => {
              openPicker("reassign", { ...appt, status: "checked_in" });
            },
          },
        },
      );
    },
    [openPicker, t, toast],
  );

  if (appointment.status !== "scheduled") {
    return null;
  }

  if (!canUserCheckInAppointment(user, appointment)) {
    return null;
  }

  const sizeClasses =
    size === "md"
      ? "px-4 py-2 text-sm"
      : "px-2 py-1 text-[10px] sm:text-xs";

  const handleQuickCheckIn = async (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    try {
      await appointmentsApi.updateAppointmentStatus(appointment.id, { status: "checked_in" });
      await invalidateAfterCheckIn(queryClient, {
        doctorIds: appointment.doctor_id ? [appointment.doctor_id] : [],
      });
      showCheckedInToast(appointment);
      onSuccess?.();
    } catch (err) {
      toast.error(checkInErrorMessage(err, t));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <div ref={splitRef} className={`relative inline-flex ${className}`}>
        <button
          type="button"
          onClick={(e) => {
            void handleQuickCheckIn(e);
          }}
          disabled={isSubmitting}
          className={`inline-flex items-center justify-center gap-1 font-semibold rounded-s-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors shadow-xs border-e border-emerald-500/40 ${sizeClasses}`}
        >
          {isSubmitting && <ToothSpinner size={12} color="#ffffff" />}
          <span>{t("appointments.patientArrived", "Patient arrived")}</span>
        </button>
        <button
          ref={menuTriggerRef}
          type="button"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          disabled={isSubmitting}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setMenuOpen((open) => !open);
          }}
          className={`inline-flex items-center justify-center font-semibold rounded-e-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 transition-colors shadow-xs px-1.5 ${sizeClasses}`}
          aria-label={t("appointments.checkInMoreOptions", "More check-in options")}
        >
          <span aria-hidden className="text-[10px] leading-none">
            ▾
          </span>
        </button>

        {menuOpen && menuPlacement && typeof document !== "undefined"
          ? createPortal(
          <div
            ref={menuPopupRef}
            role="menu"
            data-anchored-popup=""
            style={anchoredPopupStyle(menuPlacement)}
            className="print:hidden min-w-[12rem] rounded-lg border border-gray-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-900"
            onMouseDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              role="menuitem"
              className="w-full text-start px-3 py-2 text-xs font-medium text-gray-800 hover:bg-gray-50 dark:text-gray-100 dark:hover:bg-gray-800"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                openPicker("check_in", appointment);
              }}
            >
              {t(
                "appointments.checkInWithAnotherDoctor",
                "Check in with another doctor…",
              )}
            </button>
          </div>,
          document.body
        )
          : null}
      </div>

      <CheckInDoctorPicker
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        appointment={pickerAppointment}
        mode={pickerMode}
        anchorEl={splitRef.current}
        onSuccess={() => {
          onSuccess?.();
        }}
      />
    </>
  );
};
