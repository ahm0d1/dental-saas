"use client";

import React from "react";
import { useLocale } from "@/hooks";

interface FinancialTabHeaderProps {
  currentMonth: string;
  periodFrom: string;
  periodTo: string;
  onOpenAddExpense: () => void;
}

export const FinancialTabHeader: React.FC<FinancialTabHeaderProps> = ({
  currentMonth,
  periodFrom,
  periodTo,
  onOpenAddExpense,
}) => {
  const { t, formatDate } = useLocale();

  return (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 bg-gradient-to-r from-brand-900 via-brand-800 to-indigo-950 rounded-xl text-white shadow-md mb-6">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-brand-500/30 text-brand-200 border border-brand-400/20">
            {t("financial.mtdBadge", "Month-To-Date Performance")}
          </span>
        </div>
        <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
          {currentMonth ? `${currentMonth}` : `"${new Date().toLocaleString("en-US", { month: "long", year: "numeric" })}"`}
        </h2>
        <p className="text-xs sm:text-sm text-brand-200/80">
          {t("financial.periodLabel", "Showing data from")} {formatDate(periodFrom)} {t("common.to", "to")} {formatDate(periodTo)}
        </p>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenAddExpense}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-brand-900 bg-white hover:bg-brand-50 rounded-lg shadow-sm transition-all focus:outline-hidden focus:ring-2 focus:ring-white"
        >
          <span className="text-lg font-bold leading-none">+</span>
          <span>{t("expenses.recordButton", "Record Expense / Bill")}</span>
        </button>
      </div>
    </div>
  );
};
