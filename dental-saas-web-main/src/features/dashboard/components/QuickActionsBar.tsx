"use client";

import React from "react";
import Link from "next/link";
import { useCan, useLocale } from "@/hooks";
import { PlusIcon, CalenderIcon } from "@/icons";

export const QuickActionsBar: React.FC = () => {
  const { t } = useLocale();
  const canCreatePatient = useCan("patient:create");
  const canCreateAppointment = useCan("appointment:create");

  if (!canCreateAppointment && !canCreatePatient) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      {canCreateAppointment && (
        <Link
          href="/appointments/new"
          className="inline-flex items-center gap-2 rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-semibold text-white shadow-theme-xs transition-colors duration-150 hover:bg-brand-600 motion-reduce:transition-none"
        >
          <CalenderIcon className="h-6 w-6 fill-current" />
          <span>{t("dashboard.bookAppointment", "Book Appointment")}</span>
        </Link>
      )}

      {canCreatePatient && (
        <Link
          href="/patients/new"
          className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-surface px-4 py-2.5 text-sm font-semibold text-gray-700 shadow-theme-xs transition-colors duration-150 hover:bg-gray-50 motion-reduce:transition-none dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
        >
          <PlusIcon className="h-4 w-4 fill-current text-brand-500" />
          <span>{t("dashboard.newPatient", "New Patient")}</span>
        </Link>
      )}
    </div>
  );
};
