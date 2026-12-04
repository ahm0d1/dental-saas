"use client";

import React, { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ErrorState } from "@/components/common/ErrorState";
import { NavTabs } from "@/components/common/NavTabs";
import { TableSkeleton } from "@/components/common/LoadingSkeleton";
import { useAuth } from "@/context/AuthContext";
import { useCan, useLocale, useToast } from "@/hooks";
import { queryKeys } from "@/lib/query/queryKeys";
import { treasuryApi } from "../api/treasuryApi";
import { treasuryErrorMessage } from "../formError";
import { useCashMovements } from "../hooks/useCashMovements";
import {
  useCloseTreasuryDay,
  useCountTreasuryDay,
  useCreateCashMovement,
  useDeleteCashMovement,
  useHandOverDrawer,
  useReceiveHandover,
  useReviewHandover,
  useReviewTreasuryDay,
} from "../hooks/useTreasuryMutations";
import { useTreasuryDay } from "../hooks/useTreasuryDay";
import { useTreasuryStatus } from "../hooks/useTreasuryStatus";
import { offeredTreasuryDates } from "../offeredDates";
import { CashMovement, CloseTreasuryDayPayload, CountTreasuryDayPayload, CreateCashMovementPayload, HandoverCountPayload } from "../types";
import { CashMovementFormModal } from "./CashMovementFormModal";
import { HandoverCountModal } from "./HandoverCountModal";
import { HandoverPrompt } from "./HandoverPrompt";
import { HandoversList } from "./HandoversList";
import { TreasuryByPerson } from "./TreasuryByPerson";
import { TreasuryPeriods } from "./TreasuryPeriods";
import { CashMovementsSection } from "./CashMovementsSection";
import { CloseDayModal } from "./CloseDayModal";
import { OwnerAttentionBanner } from "./OwnerAttentionBanner";
import { PendingCountBanner } from "./PendingCountBanner";
import { RecordCountModal } from "./RecordCountModal";
import { ReviewDifferenceModal } from "./ReviewDifferenceModal";
import { TreasuryBreakdowns } from "./TreasuryBreakdowns";
import { TreasuryDeletedTransactions } from "./TreasuryDeletedTransactions";
import { TreasuryEarlierClosings } from "./TreasuryEarlierClosings";
import { TreasuryHeader } from "./TreasuryHeader";
import { TreasuryHistory } from "./TreasuryHistory";
import { TreasurySummary } from "./TreasurySummary";
import { TreasuryTransactions } from "./TreasuryTransactions";
import { useConfirm } from "@/components/ui/confirm-dialog";

export function TreasuryView() {
  const { t } = useLocale();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const { toast } = useToast();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canView = useCan("treasury:view");
  const canViewHistory = useCan("treasury:history");
  const canReopen = useCan("treasury:reopen");
  const canClose = useCan("treasury:close");
  const canReviewDifferences = useCan("treasury:review");
  const canReview = canReviewDifferences && canViewHistory;
  const canCreateMovement = useCan("cashMovement:create");
  const isOwner = user?.role === "owner";
  const [tab, setTab] = useState<"day" | "history">("day");

  const statusQuery = useTreasuryStatus(canView);
  const status = statusQuery.data;
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [movementOpen, setMovementOpen] = useState(false);
  const [countOpen, setCountOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [handOpen, setHandOpen] = useState(false);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [reviewTarget, setReviewTarget] = useState<null | { kind: "day" } | { kind: "handover"; id: string }>(null);

  const offered = status ? offeredTreasuryDates(status, canViewHistory) : [];
  const activeDate =
    selectedDate && (canViewHistory || offered.includes(selectedDate))
      ? selectedDate
      : status?.current_business_date ?? null;
  const activeTab = tab === "history" && canViewHistory ? "history" : "day";

  const dayQuery = useTreasuryDay(activeDate, canView);
  const movementsQuery = useCashMovements(activeDate, canView);
  const createMovement = useCreateCashMovement();
  const deleteMovement = useDeleteCashMovement();
  const closeDay = useCloseTreasuryDay();
  const countDay = useCountTreasuryDay();
  const reviewDay = useReviewTreasuryDay();
  const reviewHandover = useReviewHandover();
  const handOver = useHandOverDrawer();
  const receiveHandover = useReceiveHandover();

  const day = dayQuery.data?.business_date === activeDate ? dayQuery.data : null;
  const movements = movementsQuery.data ?? [];
  const dayIsOpen = day?.status === "open";

  async function refreshStatusDate() {
    const next = await queryClient.fetchQuery({
      queryKey: queryKeys.treasury.status(),
      queryFn: () => treasuryApi.status(),
    });
    setSelectedDate(next.current_business_date);
  }

  async function submitMovement(payload: CreateCashMovementPayload, idempotencyKey?: string) {
    await createMovement.mutateAsync({ payload, idempotencyKey });
    toast.success(t("treasury.movementSaved", "Cash movement recorded."));
  }

  async function submitClose(payload: CloseTreasuryDayPayload) {
    if (!activeDate) return;
    await closeDay.mutateAsync({ date: activeDate, payload });
    await refreshStatusDate();
    toast.success(t("treasury.closedSuccess", "Day closed."));
  }

  async function submitHandOver(payload: HandoverCountPayload) {
    await handOver.mutateAsync(payload);
    toast.success(t("treasury.handOverSaved", "Drawer handed over."));
  }

  async function submitReceive(payload: HandoverCountPayload) {
    const id = status?.pending_handover?.id;
    if (!id) return;
    await receiveHandover.mutateAsync({ id, payload });
    toast.success(t("treasury.receiveSaved", "Drawer received."));
  }

  async function submitCount(payload: CountTreasuryDayPayload) {
    if (!activeDate) return;
    const blind = day?.blind === true;
    await countDay.mutateAsync({ date: activeDate, payload });
    toast.success(
      blind
        ? t("treasury.countRecorded", "Count recorded")
        : t("treasury.countSaved", "Cash count recorded."),
    );
  }

  async function submitReview(note?: string) {
    if (!reviewTarget) return;
    if (reviewTarget.kind === "day") {
      if (!activeDate) return;
      await reviewDay.mutateAsync({ date: activeDate, note });
      return;
    }
    await reviewHandover.mutateAsync({ id: reviewTarget.id, note });
  }

  async function handleDelete(movement: CashMovement) {
    const ok = await confirm({
      title: t("treasury.confirmDelete", "Delete this cash movement?"),
      confirmLabel: t("common.delete", "Delete"),
    });
    if (!ok) return;
    try {
      await deleteMovement.mutateAsync(movement.id);
      toast.success(t("treasury.deleted", "Cash movement deleted."));
    } catch (err: unknown) {
      toast.error(treasuryErrorMessage(err, t("treasury.saveError", "Could not save.")));
    }
  }

  if (!canView) {
    return (
      <ErrorState
        statusCode={403}
        message={t("treasury.forbidden", "You do not have permission to view the treasury.")}
      />
    );
  }

  if (statusQuery.isLoading) {
    return <TableSkeleton rows={8} columns={4} />;
  }

  if (statusQuery.isError || !status || !activeDate) {
    return (
      <ErrorState
        message={t("treasury.loadError", "Could not load the treasury.")}
        onRetry={() => {
          void statusQuery.refetch();
        }}
      />
    );
  }

  const tabs = [
    { id: "day", label: t("treasury.dayTab", "Day") },
    ...(canViewHistory ? [{ id: "history", label: t("treasury.historyTab", "History") }] : []),
  ];

  return (
    <div className="space-y-6">
      {confirmDialog}
      {canReview ? (
        <OwnerAttentionBanner
          status={status}
          onSelectDate={(date) => {
            setSelectedDate(date);
            setTab("day");
          }}
        />
      ) : (
        <PendingCountBanner
          dates={status.pending_count_dates}
          onSelectDate={(date) => {
            setSelectedDate(date);
            setTab("day");
          }}
        />
      )}
      {/* Hand-over counts are blind, so only staff without history (reception) take part. */}
      {canClose && !canViewHistory && (
        <HandoverPrompt
          pending={status.pending_handover}
          holder={status.drawer_holder ?? null}
          canHandOver={status.current_business_date === status.today}
          currentUserId={user?.id ?? null}
          timezone={status.timezone}
          onHandOver={() => setHandOpen(true)}
          onReceive={() => setReceiveOpen(true)}
        />
      )}
      {tabs.length > 1 && (
        <NavTabs
          tabs={tabs}
          activeId={activeTab}
          ariaLabel={t("treasury.tabsLabel", "Treasury sections")}
          onChange={(id) => setTab(id === "history" ? "history" : "day")}
        />
      )}
      {activeTab === "history" ? (
        <TreasuryHistory
          status={status}
          canReopen={canReopen}
          canClose={canClose}
          onOpenDay={(date) => {
            setSelectedDate(date);
            setTab("day");
          }}
        />
      ) : (
        <>
          <TreasuryHeader
            status={status}
            selectedDate={activeDate}
            day={day}
            canClose={canClose}
            showClosedDay={status.last_closed_date !== null && offered.includes(status.last_closed_date)}
            showDayPicker={canViewHistory}
            onSelectDate={setSelectedDate}
            onCloseDay={() => setCloseOpen(true)}
            onRecordCount={() => setCountOpen(true)}
          />
          {dayQuery.isError ? (
            <ErrorState
              message={t("treasury.loadError", "Could not load the treasury.")}
              onRetry={() => {
                void dayQuery.refetch();
              }}
            />
          ) : !day ? (
            <TableSkeleton rows={6} columns={4} />
          ) : (
            <>
              {!day.blind && (
                <>
                  <TreasurySummary
                    day={day}
                    timezone={status.timezone}
                    canReview={canReview}
                    onReview={() => setReviewTarget({ kind: "day" })}
                  />
                  {day.earlier_closings && day.earlier_closings.length > 0 && (
                    <TreasuryEarlierClosings closings={day.earlier_closings} timezone={status.timezone} />
                  )}
                  <TreasuryBreakdowns day={day} />
                  {day.by_user && day.by_user.length > 0 && <TreasuryByPerson rows={day.by_user} />}
                  {day.periods && day.periods.length > 0 && (day.handovers?.length ?? 0) > 0 && (
                    <TreasuryPeriods periods={day.periods} timezone={status.timezone} />
                  )}
                </>
              )}
              <TreasuryTransactions
                rows={day.transactions}
                timezone={status.timezone}
                isLoading={dayQuery.isFetching}
                showDeductions={!day.blind}
              />
              {!day.blind && day.deleted_transactions && day.deleted_transactions.length > 0 && (
                <TreasuryDeletedTransactions rows={day.deleted_transactions} timezone={status.timezone} />
              )}
              <HandoversList
                handovers={day.handovers ?? []}
                blind={day.blind}
                timezone={status.timezone}
                canReview={canReview}
                onReview={(id) => setReviewTarget({ kind: "handover", id })}
              />
              <CashMovementsSection
                movements={movements}
                isLoading={movementsQuery.isLoading}
                canCreate={canCreateMovement}
                canDelete={isOwner && dayIsOpen}
                businessDate={activeDate}
                currentBusinessDate={status.current_business_date}
                dayIsOpen={dayIsOpen}
                onCreate={() => setMovementOpen(true)}
                onDelete={(movement) => {
                  void handleDelete(movement);
                }}
              />
            </>
          )}
        </>
      )}

      <CashMovementFormModal
        isOpen={movementOpen}
        onClose={() => setMovementOpen(false)}
        onSubmit={submitMovement}
      />
      <HandoverCountModal
        isOpen={handOpen}
        mode="hand"
        onClose={() => setHandOpen(false)}
        onSubmit={submitHandOver}
      />
      <HandoverCountModal
        isOpen={receiveOpen}
        mode="receive"
        onClose={() => setReceiveOpen(false)}
        onSubmit={submitReceive}
      />
      {day && (
        <>
          <RecordCountModal
            isOpen={countOpen}
            blind={day.blind}
            pastDay={activeDate < status.today}
            expectedCash={day.blind ? undefined : day.closing?.expected_cash ?? day.cash?.expected}
            onClose={() => setCountOpen(false)}
            onSubmit={submitCount}
          />
          <CloseDayModal
            isOpen={closeOpen}
            blind={day.blind}
            expectedCash={day.blind ? undefined : day.cash?.expected}
            onClose={() => setCloseOpen(false)}
            onSubmit={submitClose}
          />
        </>
      )}
      <ReviewDifferenceModal
        isOpen={reviewTarget !== null}
        onClose={() => setReviewTarget(null)}
        onSubmit={submitReview}
      />
    </div>
  );
}
