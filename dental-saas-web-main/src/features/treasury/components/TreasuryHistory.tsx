"use client";

import React, { useState } from "react";
import { Column, DataTable } from "@/components/common/DataTable";
import { DateFilter } from "@/components/common/DateFilter";
import { ErrorState } from "@/components/common/ErrorState";
import { formatCalendarDate } from "@/features/lab-works/utils/labWorkDates";
import { useLocale, useToast } from "@/hooks";
import { moneySign } from "../money";
import { treasuryErrorMessage } from "../formError";
import { defaultMonth, monthRange, validateCustomRange } from "../historyRange";
import { useTreasuryHistory } from "../hooks/useTreasuryHistory";
import { useCountTreasuryDay, useReopenTreasuryDay } from "../hooks/useTreasuryMutations";
import { CountTreasuryDayPayload, TreasuryHistoryDay, TreasuryStatus } from "../types";
import { RecordCountModal } from "./RecordCountModal";
import { TreasuryHistoryTotals } from "./TreasuryHistoryTotals";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { DateInput } from "@/components/form/DateInput";

interface TreasuryHistoryProps {
  status: TreasuryStatus;
  canReopen: boolean;
  canClose: boolean;
  onOpenDay: (date: string) => void;
}

export function TreasuryHistory({ status, canReopen, canClose, onOpenDay }: TreasuryHistoryProps) {
  const { t, locale, formatCurrency } = useLocale();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const { toast } = useToast();
  const [month, setMonth] = useState(defaultMonth(status.today));
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [countDate, setCountDate] = useState<string | null>(null);
  const reopenDay = useReopenTreasuryDay();
  const countDay = useCountTreasuryDay();

  const bothSet = from !== "" && to !== "";
  const customError = bothSet ? validateCustomRange(from, to) : null;
  const range = bothSet ? (customError ? null : { from, to }) : monthRange(month);
  const historyQuery = useTreasuryHistory(range?.from ?? null, range?.to ?? null, range !== null);
  const report = historyQuery.data;
  const countRow = report?.days.find((row) => row.business_date === countDate) ?? null;

  const format = (value: string) =>
    formatCurrency(value, "EGP", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function statusLabel(row: TreasuryHistoryDay): string {
    if (row.status === "open") return t("treasury.open", "Open");
    if (row.auto_closed) return t("treasury.closedAutomatically", "Closed automatically");
    return t("treasury.closedByHand", "Closed by hand");
  }

  async function handleReopen(date: string) {
    const ok = await confirm({
      title: t("treasury.confirmReopen", "Reopen this day? It stays open until it is closed again."),
      confirmLabel: t("treasury.reopen", "Reopen"),
      tone: "primary",
    });
    if (!ok) return;
    try {
      await reopenDay.mutateAsync(date);
      toast.success(t("treasury.reopened", "Day reopened."));
    } catch (err: unknown) {
      toast.error(treasuryErrorMessage(err, t("treasury.saveError", "Could not save.")));
    }
  }

  async function submitCount(payload: CountTreasuryDayPayload) {
    if (!countDate) return;
    await countDay.mutateAsync({ date: countDate, payload });
    toast.success(t("treasury.countSaved", "Cash count recorded."));
  }

  const columns: Column<TreasuryHistoryDay>[] = [
    {
      header: t("treasury.date", "Date"),
      cell: (row) => formatCalendarDate(row.business_date, locale),
    },
    {
      header: t("treasury.status", "Status"),
      cell: (row) => statusLabel(row),
    },
    {
      header: t("treasury.openingCash", "Opening cash"),
      cell: (row) => format(row.opening_cash),
    },
    {
      header: t("treasury.cashIn", "Cash in"),
      cell: (row) => format(row.cash_in),
    },
    {
      header: t("treasury.cashOut", "Cash out"),
      cell: (row) => format(row.cash_out),
    },
    {
      header: t("treasury.expectedCash", "Expected cash"),
      cell: (row) => format(row.expected_cash),
    },
    {
      header: t("treasury.countedCash", "Counted cash"),
      cell: (row) => {
        const canRecord = canClose && row.status === "closed" && row.counted_cash === null;
        const counted =
          row.counted_cash === null
            ? row.status === "closed"
              ? t("treasury.pendingCount", "Pending")
              : "—"
            : format(row.counted_cash);
        return (
          <span className="inline-flex flex-wrap items-center gap-2">
            <span>{counted}</span>
            {canRecord && (
              <button
                type="button"
                className="rounded-md border border-gray-200 px-2 py-1 text-xs dark:border-gray-700"
                aria-label={t("treasury.recordCountFor", "Record cash count for {date}").replace(
                  "{date}",
                  formatCalendarDate(row.business_date, locale),
                )}
                onClick={(event) => {
                  event.stopPropagation();
                  setCountDate(row.business_date);
                }}
              >
                {t("treasury.recordCount", "Record cash count")}
              </button>
            )}
          </span>
        );
      },
    },
    {
      header: t("treasury.difference", "Difference"),
      cell: (row) => {
        const sign = moneySign(row.difference);
        const color =
          sign === "negative"
            ? "text-rose-600 dark:text-rose-400"
            : sign === "positive"
              ? "text-emerald-600 dark:text-emerald-400"
              : "";
        return <span className={color}>{row.difference === null ? "—" : format(row.difference)}</span>;
      },
    },
    {
      header: t("treasury.countedBy", "Counted by"),
      cell: (row) => {
        const name = row.counted_by?.name ?? "—";
        const own = row.count_difference ?? null;
        if (own === null || own === row.difference) return name;
        return (
          <span className="flex flex-col">
            <span>{name}</span>
            <span className="text-xs text-gray-500 dark:text-gray-400">
              {t("treasury.countDifferenceOnRow", "Since the last hand-over: {amount}").replace("{amount}", format(own))}
            </span>
          </span>
        );
      },
    },
    {
      header: t("common.actions", "Actions"),
      className: "text-end",
      cell: (row) =>
        canReopen && row.status === "closed" && row.business_date === status.last_closed_date ? (
          <button
            type="button"
            className="rounded-md border border-gray-200 px-2 py-1 text-xs dark:border-gray-700"
            aria-label={t("treasury.reopenDayFor", "Reopen {date}").replace(
              "{date}",
              formatCalendarDate(row.business_date, locale),
            )}
            onClick={(event) => {
              event.stopPropagation();
              void handleReopen(row.business_date);
            }}
          >
            {t("treasury.reopenDay", "Reopen day")}
          </button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      {confirmDialog}
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        <label className="space-y-1 text-sm text-gray-600 dark:text-gray-300">
          <span className="block">{t("treasury.month", "Month")}</span>
          <DateInput
            mode="month"
            aria-label={t("treasury.month", "Month")}
            value={month}
            onChange={(next) => {
              if (next) setMonth(next);
            }}
            className="h-9 w-40 rounded-lg border border-gray-200 bg-gray-50 px-3 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-white"
          />
        </label>
        <DateFilter
          id="treasury-history-from"
          label={t("treasury.rangeFrom", "From")}
          value={from}
          onChange={setFrom}
        />
        <DateFilter
          id="treasury-history-to"
          label={t("treasury.rangeTo", "To")}
          value={to}
          onChange={setTo}
        />
      </div>
      {customError && (
        <p role="alert" className="text-sm text-rose-600">
          {customError === "order"
            ? t("treasury.rangeOrder", "The start date must be on or before the end date.")
            : t("treasury.rangeTooLong", "A range can cover at most 93 days.")}
        </p>
      )}
      {historyQuery.isError ? (
        <ErrorState
          message={t("treasury.loadError", "Could not load the treasury.")}
          onRetry={() => {
            void historyQuery.refetch();
          }}
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            data={report?.days ?? []}
            isLoading={historyQuery.isLoading}
            keyExtractor={(row) => row.business_date}
            emptyTitle={t("treasury.noHistory", "No treasury days in this range.")}
            onRowClick={(row) => onOpenDay(row.business_date)}
          />
          {report && <TreasuryHistoryTotals totals={report.totals} />}
        </>
      )}
      {countRow && (
        <RecordCountModal
          isOpen={countDate !== null}
          pastDay={countRow.business_date < status.today}
          expectedCash={countRow.expected_cash}
          onClose={() => setCountDate(null)}
          onSubmit={submitCount}
        />
      )}
    </div>
  );
}
