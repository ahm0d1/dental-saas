"use client";

import React, { useEffect, useState } from "react";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import { useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { CopyIcon } from "@/icons";
import { WORKING_DAY_KEYS, type WorkingDayKey } from "@/features/staff/constants/workingDays";
import { copyDayToAll } from "../clinicHoursUtils";
import { createDefaultClinicWorkingHours } from "../defaults";
import { clinicHoursApi } from "../api/clinicHoursApi";
import type { ClinicWorkingHoursSchedule } from "../types";
import { useClinicHours } from "../useClinicHours";
import Checkbox from "@/components/form/input/Checkbox";
import { TimeSelect } from "@/components/form/TimeSelect";

export const ClinicHoursEditor: React.FC = () => {
  const { t } = useLocale();
  const { toast } = useToast();
  const { schedule: serverSchedule, isLoading, invalidate } = useClinicHours();

  const [draft, setDraft] = useState<ClinicWorkingHoursSchedule>(createDefaultClinicWorkingHours());
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isLoading) {
      setDraft(serverSchedule);
    }
  }, [isLoading, serverSchedule]);

  const updateDay = (day: WorkingDayKey, patch: Partial<ClinicWorkingHoursSchedule[WorkingDayKey]>) => {
    setDraft((prev) => ({
      ...prev,
      [day]: { ...prev[day], ...patch },
    }));
  };

  const handleCopyToAll = (sourceDay: WorkingDayKey) => {
    setDraft((prev) => copyDayToAll(prev, sourceDay));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError(null);
    setFieldErrors({});
    setIsSaving(true);

    try {
      await clinicHoursApi.updateWorkingHours(draft);
      await invalidate();
      toast.success(t("clinicHours.saveSuccess", "Clinic hours saved."));
    } catch (err) {
      if (err instanceof ApiError) {
        setGeneralError(err.message);
        if (err.errors) {
          setFieldErrors(err.errors);
        }
      } else {
        setGeneralError(t("clinicHours.saveError", "Could not save clinic hours."));
      }
    } finally {
      setIsSaving(false);
    }
  };

  const inputClass =
    "h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 focus:border-brand-500 focus:outline-hidden dark:border-gray-800 dark:bg-gray-900 dark:text-white";

  if (isLoading) {
    return (
      <div className="space-y-3 p-6">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-14 animate-pulse rounded-lg bg-gray-100 dark:bg-gray-800" />
        ))}
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {generalError && <FormErrorAlert message={generalError} />}
      {fieldErrors.working_hours?.[0] && (
        <p className="text-sm text-red-600 dark:text-red-400">{fieldErrors.working_hours[0]}</p>
      )}

      <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
        <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-800">
          <thead className="bg-gray-50 dark:bg-gray-850">
            <tr>
              <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">
                {t("clinicHours.day", "Day")}
              </th>
              <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">
                {t("clinicHours.open", "Open")}
              </th>
              <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">
                {t("clinicHours.from", "From")}
              </th>
              <th className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-gray-500">
                {t("clinicHours.to", "To")}
              </th>
              <th className="w-12 px-2 py-3 text-center text-xs font-semibold uppercase tracking-wide text-gray-500">
                <span className="sr-only">{t("clinicHours.copyToAllDays", "Copy to all days")}</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 bg-white dark:divide-gray-800 dark:bg-gray-900">
            {WORKING_DAY_KEYS.map((day) => {
              const row = draft[day];
              const dayLabel = t(`staff.days.${day}`, day);
              return (
                <tr key={day}>
                  <td className="px-4 py-3 text-sm font-medium text-gray-800 dark:text-gray-100">
                    {dayLabel}
                  </td>
                  <td className="px-4 py-3">
                    <label className="inline-flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                      <Checkbox
                        checked={row.is_open}
                        onChange={(is_open) => updateDay(day, { is_open })}
                      />
                      {row.is_open
                        ? t("clinicHours.openYes", "Open")
                        : t("clinicHours.closed", "Closed")}
                    </label>
                  </td>
                  <td className="px-4 py-3">
                    <TimeSelect
                      disabled={!row.is_open}
                      value={row.open}
                      onChange={(open) => updateDay(day, { open })}
                      aria-label={`${dayLabel} ${t("clinicHours.from", "From")}`}
                      className={inputClass}
                    />
                    {fieldErrors[`${day}.close`]?.[0] && (
                      <p className="mt-1 text-xs text-red-600">{fieldErrors[`${day}.close`][0]}</p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <TimeSelect
                      disabled={!row.is_open}
                      value={row.close}
                      onChange={(close) => updateDay(day, { close })}
                      aria-label={`${dayLabel} ${t("clinicHours.to", "To")}`}
                      className={inputClass}
                    />
                  </td>
                  <td className="px-2 py-3 text-center">
                    <button
                      type="button"
                      disabled={!row.is_open}
                      onClick={() => handleCopyToAll(day)}
                      title={t("clinicHours.copyToAllDaysTooltip", "Copy this day's hours to all other days")}
                      aria-label={t("clinicHours.copyToAllDays", "Copy to all days")}
                      className="inline-flex size-9 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-100 hover:text-brand-600 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-brand-400"
                    >
                      <CopyIcon className="h-6 w-6 fill-current" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-gray-500 dark:text-gray-400">
        {t(
          "clinicHours.hint",
          "Appointments can only be booked during open hours. Times use the clinic wall-clock timezone configured on the server."
        )}
      </p>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={isSaving}
          className="inline-flex items-center gap-2 rounded-lg bg-brand-500 px-5 py-2.5 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-50"
        >
          {isSaving ? t("common.saving", "Saving...") : t("common.saveChanges", "Save Changes")}
        </button>
      </div>
    </form>
  );
};
