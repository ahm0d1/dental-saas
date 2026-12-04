"use client";

import React from "react";
import { clinicTimeLabel } from "@/features/waitlist/utils/clinicDateTime";
import { useLocale } from "@/hooks";
import { moneySign } from "../money";
import { TreasuryHandover } from "../types";

interface HandoversListProps {
  handovers: TreasuryHandover[];
  blind: boolean;
  timezone: string;
  canReview?: boolean;
  onReview?: (id: string) => void;
}

function when(iso: string | null | undefined, timezone: string, isArabic: boolean): string {
  if (!iso) return "";
  return clinicTimeLabel(iso, timezone, isArabic);
}

export function HandoversList({ handovers, blind, timezone, canReview = false, onReview }: HandoversListProps) {
  const { t, locale, formatCurrency } = useLocale();
  const isArabic = locale === "ar";
  if (handovers.length === 0) return null;

  const format = (value: string) =>
    formatCurrency(value, "EGP", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900">
      <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
        {t("treasury.handoversTitle", "Hand-overs")}
      </h2>
      <ul className="mt-3 space-y-4">
        {handovers.map((handover) => {
          const handedName = handover.handed_by?.name ?? "";
          const receivedName = handover.received_by?.name ?? "";
          return (
            <li key={handover.id} className="rounded-lg border border-gray-100 p-3 dark:border-gray-800">
              <p className="text-sm font-medium text-gray-900 dark:text-white">
                {t("treasury.handoverHanded", "Handed by {name} at {time}")
                  .replace("{name}", handedName)
                  .replace("{time}", when(handover.handed_at, timezone, isArabic))}
              </p>
              <p className="mt-1 text-sm text-gray-700 dark:text-gray-200">
                {handover.status === "received" && receivedName
                  ? t("treasury.handoverReceived", "Received by {name} at {time}")
                      .replace("{name}", receivedName)
                      .replace("{time}", when(handover.received_at, timezone, isArabic))
                  : t("treasury.handoverPending", "Waiting to be received")}
              </p>
              <p className="mt-1 text-xs font-semibold uppercase text-gray-500">
                {handover.status === "received"
                  ? t("treasury.handoverStatusReceived", "Received")
                  : t("treasury.handoverPending", "Waiting to be received")}
              </p>
              {!blind && (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <AmountSide
                    title={t("treasury.handoverSideHand", "Hand-over")}
                    expected={handover.expected_cash}
                    counted={handover.handed_cash}
                    difference={handover.handover_difference}
                    notes={handover.notes}
                    format={format}
                    expectedLabel={t("treasury.handoverExpected", "Expected")}
                    countedLabel={t("treasury.handoverCounted", "Counted")}
                    differenceLabel={t("treasury.difference", "Difference")}
                    notesLabel={t("treasury.notes", "Notes")}
                  />
                  {handover.status === "received" && (
                    <AmountSide
                      title={t("treasury.handoverSideReceive", "Receive")}
                      expected={handover.received_expected}
                      counted={handover.received_cash}
                      difference={handover.receive_difference}
                      notes={handover.received_notes}
                      format={format}
                      expectedLabel={t("treasury.handoverExpected", "Expected")}
                      countedLabel={t("treasury.handoverCounted", "Counted")}
                      differenceLabel={t("treasury.difference", "Difference")}
                      notesLabel={t("treasury.notes", "Notes")}
                    />
                  )}
                </div>
              )}
              {!blind && canReview && handover.needs_review && onReview && (
                <button
                  type="button"
                  onClick={() => onReview(handover.id)}
                  className="mt-3 rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white"
                >
                  {t("treasury.markReviewed", "Mark as reviewed")}
                </button>
              )}
              {!blind && handover.reviewed_by && (
                <p className="mt-2 text-sm font-medium text-gray-800 dark:text-gray-100">
                  {t("treasury.reviewedByAt", "Reviewed by {name} at {time}")
                    .replace("{name}", handover.reviewed_by.name)
                    .replace("{time}", when(handover.reviewed_at, timezone, isArabic))}
                </p>
              )}
              {!blind && handover.review_note ? (
                <p className="mt-1 text-sm text-gray-700 dark:text-gray-200">{handover.review_note}</p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function AmountSide({
  title,
  expected,
  counted,
  difference,
  notes,
  format,
  expectedLabel,
  countedLabel,
  differenceLabel,
  notesLabel,
}: {
  title: string;
  expected?: string | null;
  counted?: string | null;
  difference?: string | null;
  notes?: string | null;
  format: (value: string) => string;
  expectedLabel: string;
  countedLabel: string;
  differenceLabel: string;
  notesLabel: string;
}) {
  if (expected == null && counted == null && difference == null && !notes) return null;
  const negative = moneySign(difference) === "negative";

  return (
    <div>
      <h3 className="text-xs font-semibold uppercase text-gray-500">{title}</h3>
      <dl className="mt-2 space-y-1">
        {expected != null && (
          <div className="flex justify-between gap-3 text-sm">
            <dt className="text-gray-500">{expectedLabel}</dt>
            <dd className="font-mono text-gray-900 dark:text-white">{format(expected)}</dd>
          </div>
        )}
        {counted != null && (
          <div className="flex justify-between gap-3 text-sm">
            <dt className="text-gray-500">{countedLabel}</dt>
            <dd className="font-mono text-gray-900 dark:text-white">{format(counted)}</dd>
          </div>
        )}
        {difference != null && (
          <div className="flex justify-between gap-3 text-sm">
            <dt className="text-gray-500">{differenceLabel}</dt>
            <dd
              data-testid="handover-difference"
              className={`font-mono font-semibold ${negative ? "text-rose-600 dark:text-rose-400" : "text-gray-900 dark:text-white"}`}
            >
              {format(difference)}
            </dd>
          </div>
        )}
      </dl>
      {notes ? (
        <p className="mt-2 text-sm text-gray-700 dark:text-gray-200">
          <span className="font-medium">{notesLabel}: </span>
          {notes}
        </p>
      ) : null}
    </div>
  );
}
