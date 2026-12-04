"use client";

import React, { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { User } from "@/types";
import { CreateStaffPayload, staffApi, UpdateStaffPayload } from "../api/staffApi";
import {
  roleUsesWorkingDays,
  StaffAssignableRole,
  WORKING_DAY_KEYS,
  WorkingDayKey,
} from "../constants/workingDays";
import { SelectMenu } from "@/components/form/SelectMenu";

interface StaffFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  staffMember?: User | null;
  onSuccess: () => void;
}

function parseStaffRole(role: string | undefined): StaffAssignableRole {
  if (role === "receptionist") {
    return role;
  }
  return "doctor";
}

function normalizeWorkingDaysFromUser(user: User | null | undefined): WorkingDayKey[] {
  if (!user?.working_days?.length) {
    return [];
  }
  return user.working_days.filter((day): day is WorkingDayKey =>
    (WORKING_DAY_KEYS as readonly string[]).includes(day)
  );
}

export const StaffFormModal: React.FC<StaffFormModalProps> = ({
  isOpen,
  onClose,
  staffMember,
  onSuccess,
}) => {
  const { t } = useLocale();
  const { toast } = useToast();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<StaffAssignableRole>("doctor");
  const [password, setPassword] = useState("");
  const [locale, setLocale] = useState<"en" | "ar">("en");
  const [workingDays, setWorkingDays] = useState<WorkingDayKey[]>([]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [workingDaysError, setWorkingDaysError] = useState<string | null>(null);

  const isEdit = !!staffMember;
  const showWorkingDays = roleUsesWorkingDays(role);

  useEffect(() => {
    if (staffMember) {
      const nextRole = parseStaffRole(staffMember.role);
      setName(staffMember.name || "");
      setEmail(staffMember.email || "");
      setPhone(staffMember.phone || "");
      setRole(nextRole);
      setPassword("");
      setLocale(staffMember.locale || "en");
      setWorkingDays(
        roleUsesWorkingDays(nextRole) ? normalizeWorkingDaysFromUser(staffMember) : []
      );
    } else {
      setName("");
      setEmail("");
      setPhone("");
      setRole("doctor");
      setPassword("");
      setLocale("en");
      setWorkingDays([]);
    }
    setGeneralError(null);
    setFieldErrors({});
    setWorkingDaysError(null);
  }, [staffMember, isOpen]);

  const handleRoleChange = (nextRole: StaffAssignableRole) => {
    setRole(nextRole);
    if (!roleUsesWorkingDays(nextRole)) {
      setWorkingDays([]);
      setWorkingDaysError(null);
    }
  };

  const toggleWorkingDay = (day: WorkingDayKey) => {
    setWorkingDays((prev) => {
      const next = prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day];
      if (next.length > 0) {
        setWorkingDaysError(null);
      }
      return next;
    });
  };

  const applyWorkingDaysToPayload = (
    payload: CreateStaffPayload | UpdateStaffPayload
  ): void => {
    if (roleUsesWorkingDays(role)) {
      payload.working_days = [...workingDays];
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError(null);
    setFieldErrors({});
    setWorkingDaysError(null);

    if (showWorkingDays && workingDays.length === 0) {
      setWorkingDaysError(
        t(
          "staff.workingDaysRequired",
          "Select at least one working day for this role."
        )
      );
      return;
    }

    setIsSubmitting(true);

    try {
      if (staffMember) {
        const payload: UpdateStaffPayload = {
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim() ? phone.trim() : null,
          role,
          locale,
        };
        if (password.trim()) {
          payload.password = password.trim();
        }
        applyWorkingDaysToPayload(payload);
        await staffApi.updateStaff(staffMember.id, payload);
        toast.success(t("staff.updateSuccess", "Staff member updated successfully"));
      } else {
        const payload: CreateStaffPayload = {
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim() ? phone.trim() : null,
          role,
          password: password.trim(),
          locale,
        };
        applyWorkingDaysToPayload(payload);
        await staffApi.createStaff(payload);
        toast.success(t("staff.createSuccess", "Staff member created successfully"));
      }

      onSuccess();
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setGeneralError(err.message);
        if (err.errors) {
          setFieldErrors(err.errors);
        }
      } else {
        setGeneralError(
          t("common.unexpectedError", "An unexpected error occurred. Please try again.")
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      busy={isSubmitting}
      title={
        isEdit
          ? t("staff.editTitle", "Edit Staff Member")
          : t("staff.createTitle", "Add New Staff Member")
      }
      className="max-w-lg p-6"
    >
      <FormErrorAlert message={generalError} errors={fieldErrors} />

      <form onSubmit={handleSubmit} className="space-y-4">
        <FormField
          label={t("staff.name", "Full Name")}
          required
          error={fieldErrors.name}
        >
          <input
            type="text"
            required
            maxLength={255}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("staff.namePlaceholder", "Dr. John Doe or Jane Smith")}
            className="w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
          />
        </FormField>

        <FormField
          label={t("staff.email", "Email Address")}
          required
          error={fieldErrors.email}
        >
          <input
            type="email"
            required
            maxLength={255}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t("staff.emailPlaceholder", "staff@clinic.com")}
            className="w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
          />
        </FormField>

        <FormField
          label={t("staff.phone", "Phone Number (Optional)")}
          error={fieldErrors.phone}
        >
          <input
            type="tel"
            maxLength={50}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={t("staff.phonePlaceholder", "+1 234 567 8900")}
            className="w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
          />
        </FormField>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormField
            label={t("staff.role", "Staff Role")}
            required
            error={fieldErrors.role}
          >
            <SelectMenu
              aria-label={t("staff.role", "Staff Role")}
              value={role}
              onChange={(next) => handleRoleChange(next as StaffAssignableRole)}
              options={[
                { value: "doctor", label: t("enums.role.doctor", "Doctor") },
                { value: "receptionist", label: t("enums.role.receptionist", "Receptionist") },
              ]}
            />
          </FormField>

          <FormField
            label={t("staff.locale", "Preferred Language")}
            error={fieldErrors.locale}
          >
            <SelectMenu
              aria-label={t("staff.locale", "Preferred Language")}
              value={locale}
              onChange={(next) => setLocale(next as "en" | "ar")}
              options={[
                { value: "en", label: t("staff.english", "English") },
                { value: "ar", label: t("staff.arabic", "Arabic (العربية)") },
              ]}
            />
          </FormField>
        </div>

        {showWorkingDays && (
          <FormField
            label={t("staff.workingDays", "Working Days")}
            required
            error={fieldErrors.working_days}
          >
            <div className="flex flex-wrap gap-2">
              {WORKING_DAY_KEYS.map((day) => {
                const selected = workingDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleWorkingDay(day)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-full border transition-colors ${
                      selected
                        ? "bg-brand-500 border-brand-500 text-white shadow-theme-xs"
                        : "bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:border-brand-400"
                    }`}
                  >
                    {t(`staff.days.${day}`, day)}
                  </button>
                );
              })}
            </div>
            {workingDaysError && (
              <p className="mt-1.5 text-xs text-error-500" role="alert">
                {workingDaysError}
              </p>
            )}
          </FormField>
        )}

        <FormField
          label={t("staff.password", "Password")}
          required={!isEdit}
          error={fieldErrors.password}
          hint={
            isEdit
              ? t(
                  "staff.passwordEditHint",
                  "Leave blank to keep the current password unchanged"
                )
              : undefined
          }
        >
          <input
            type="password"
            required={!isEdit}
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={
              isEdit
                ? t("staff.passwordPlaceholder", "Leave blank to keep unchanged")
                : t("staff.passwordPlaceholder", "Minimum 8 characters")
            }
            className="w-full h-10 px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white dark:bg-gray-900 dark:border-gray-800 text-gray-800 dark:text-white focus:border-brand-500 focus:outline-hidden"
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
            <span>
              {isEdit
                ? t("common.saveChanges", "Save Changes")
                : t("staff.createButton", "Add Staff Member")}
            </span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
