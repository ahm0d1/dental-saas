"use client";

import React, { useRef } from "react";
import { useAuth, useLocale, useModal } from "@/hooks";
import { Appointment } from "@/types";
import { canUserCheckInAppointment } from "../utils/checkInDoctorUtils";
import { CheckInDoctorPicker } from "./CheckInDoctorPicker";

interface ChangeDoctorButtonProps {
  appointment: Appointment;
  onSuccess?: () => void;
  className?: string;
  size?: "sm" | "md";
  variant?: "button" | "menuitem";
  onMenuAction?: () => void;
}

export const ChangeDoctorButton: React.FC<ChangeDoctorButtonProps> = ({
  appointment,
  onSuccess,
  className = "",
  size = "sm",
  variant = "button",
  onMenuAction,
}) => {
  const { user } = useAuth();
  const { t } = useLocale();
  const { isOpen, openModal, closeModal } = useModal();
  const anchorRef = useRef<HTMLButtonElement>(null);

  if (appointment.status !== "checked_in") {
    return null;
  }

  if (!canUserCheckInAppointment(user, appointment)) {
    return null;
  }

  const sizeClasses =
    size === "md"
      ? "px-4 py-2 text-sm"
      : "px-2 py-1 text-[10px] sm:text-xs";

  const open = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    onMenuAction?.();
    openModal();
  };

  return (
    <>
      {variant === "menuitem" ? (
        <button
          type="button"
          role="menuitem"
          ref={anchorRef}
          onClick={open}
          className={`w-full text-start px-3 py-2 text-xs font-medium text-gray-800 hover:bg-gray-50 dark:text-gray-100 dark:hover:bg-gray-800 ${className}`}
        >
          {t("appointments.changeDoctor", "Change doctor")}
        </button>
      ) : (
        <button
          type="button"
          ref={anchorRef}
          onClick={open}
          className={`inline-flex items-center justify-center gap-1 font-semibold rounded-lg bg-brand-600 text-white hover:bg-brand-700 transition-colors shadow-xs ${sizeClasses} ${className}`}
        >
          <span>{t("appointments.changeDoctor", "Change doctor")}</span>
        </button>
      )}

      <CheckInDoctorPicker
        isOpen={isOpen}
        onClose={closeModal}
        appointment={appointment}
        mode="reassign"
        anchorEl={anchorRef.current}
        onSuccess={onSuccess}
      />
    </>
  );
};
