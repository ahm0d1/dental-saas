"use client";

import React from "react";
import { clinicTimeLabel } from "@/features/waitlist/utils/clinicDateTime";
import { useLocale } from "@/hooks";
import { moneySign } from "../money";
import { TreasuryDrawerPeriod } from "../types";

interface TreasuryPeriodsProps {
  periods: TreasuryDrawerPeriod[];
  timezone: string;
}

function clock(iso: string | null, timezone: string, isArabic: boolean): string | null {
  if (!iso) return null;
  return clinicTimeLabel(iso, timezone, isArabic) || null;
}

export function TreasuryPeriods({ periods, timezone }: TreasuryPeriodsProps) {
  const { t, locale, formatCurrency } = useLocale();
  const isArabic = locale === "ar";
  const format = (value: string) =>
    formatCurrency(value, "EGP", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
        {t("treasury.drawerPeriods", "Drawer periods")}
      </h2>
      <ul className="mt-3 space-y-4">
        {periods.map((period, index) => {
          const from = clock(period.from, timezone, isArabic);
          const to = clock(period.to, timezone, isArabic);
          const range = from && to
            ? t("treasury.periodRange", "{from} – {to}").replace("{from}", from).replace("{to}", to)
            : from
              ? t("treasury.periodSince", "From {time}").replace("{time}", from)
              : to
                ? t("treasury.periodUntil", "Until {time}").replace("{time}", to)
                : null;
          const negative = moneySign(period.difference) === "negative";

          return (
            <li key={`${period.ends_with}-${period.from ?? "start"}-${index}`} className="rounded-lg border border-gray-100 p-3 dark:border-gray-800">
              <p className="text-sm font-medium text-gray-900 dark:text-white">
                {period.holder?.name?.trim() || t("treasury.unassigned", "Unassigned")}
              </p>
              {range && <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">{range}</p>}
              <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <div>
                  <dt className="text-xs text-gray-500">{t("treasury.openingCash", "Opening cash")}</dt>
                  <dd className="font-mono text-gray-900 dark:text-white">{format(period.opening)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-gray-500">{t("treasury.expectedCash", "Expected cash")}</dt>
                  <dd className="font-mono text-gray-900 dark:text-white">{format(period.expected)}</dd>
                </div>
                {period.counted == null ? (
                  <div className="col-span-2">
                    <dd className="text-sm font-medium text-gray-700 dark:text-gray-200">
                      {t("treasury.notCountedYet", "Not counted yet")}
                    </dd>
                  </div>
                ) : (
                  <>
                    <div>
                      <dt className="text-xs text-gray-500">{t("treasury.countedCash", "Counted cash")}</dt>
                      <dd className="font-mono text-gray-900 dark:text-white">{format(period.counted)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-gray-500">{t("treasury.difference", "Difference")}</dt>
                      <dd
                        data-testid="period-difference"
                        className={`font-mono font-semibold ${negative ? "text-rose-600 dark:text-rose-400" : "text-gray-900 dark:text-white"}`}
                      >
                        {period.difference == null
                          ? t("treasury.notCountedYet", "Not counted yet")
                          : format(period.difference)}
                      </dd>
                    </div>
                  </>
                )}
              </dl>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
