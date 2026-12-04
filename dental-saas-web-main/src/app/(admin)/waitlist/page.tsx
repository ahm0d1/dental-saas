"use client";

import React, { Suspense, useState } from "react";
import { ErrorState } from "@/components/common/ErrorState";
import { TableSkeleton } from "@/components/common/LoadingSkeleton";
import { useCan, useLocale, useTableFilters, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { PlusIcon } from "@/icons";
import { WaitlistEntryModal } from "@/features/waitlist/components/WaitlistEntryModal";
import { WaitlistFilters } from "@/features/waitlist/components/WaitlistFilters";
import { WaitlistTable } from "@/features/waitlist/components/WaitlistTable";
import { useWaitlistEntries } from "@/features/waitlist/hooks/useWaitlistEntries";
import { useRemoveWaitlistEntry } from "@/features/waitlist/hooks/useWaitlistMutations";
import { WaitlistEntry, WaitlistListStatus, WaitlistSort } from "@/features/waitlist/types";
import { useConfirm } from "@/components/ui/confirm-dialog";

const LIST_STATUSES: readonly string[] = ["waiting", "expired", "booked", "removed", "all"];

function isWaitlistStatus(value: string): value is WaitlistListStatus {
  return LIST_STATUSES.includes(value);
}

function WaitlistPageContent() {
  const { t } = useLocale();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const { toast } = useToast();
  const canView = useCan("waitlist:view");
  const canManage = useCan("waitlist:manage");
  const removeEntry = useRemoveWaitlistEntry();

  const { filters, setFilter } = useTableFilters<{
    status: string;
    doctor_id: string;
    date: string;
    search: string;
    sort: string;
    page: number;
    per_page: number;
  }>({
    status: "waiting",
    doctor_id: "",
    date: "",
    search: "",
    sort: "oldest",
    page: 1,
    per_page: 15,
  });

  const status: WaitlistListStatus = isWaitlistStatus(filters.status) ? filters.status : "waiting";
  const sort: WaitlistSort = filters.sort === "date_from" ? "date_from" : "oldest";
  const listFilters = {
    status,
    doctor_id: filters.doctor_id,
    date: filters.date,
    search: filters.search,
    sort,
    page: filters.page,
    per_page: filters.per_page,
  };

  const entriesQuery = useWaitlistEntries(listFilters, canView);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<WaitlistEntry | null>(null);

  const openCreate = () => {
    setEditing(null);
    setIsModalOpen(true);
  };

  const handleRemove = async (entry: WaitlistEntry) => {
    const message = t("waitlist.removeConfirm", "Remove {name} from the waitlist?").replace(
      "{name}",
      entry.patient.full_name
    );
    if (!(await confirm({ title: message, confirmLabel: t("common.remove", "Remove") }))) return;

    try {
      await removeEntry.mutateAsync(entry.id);
      toast.success(t("waitlist.removeSuccess", "Removed from the waitlist"));
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.getDisplayMessage(t("waitlist.removeError", "Could not remove this entry."))
          : t("waitlist.removeError", "Could not remove this entry.")
      );
    }
  };

  if (!canView) {
    return (
      <ErrorState
        statusCode={403}
        message={t(
          "common.forbiddenMessage",
          "You do not have permission to view or manage this resource. Please contact your clinic administrator."
        )}
      />
    );
  }

  const loadError = entriesQuery.error;
  const filtered = Boolean(filters.search || filters.doctor_id || filters.date || status !== "waiting");

  return (
    <div className="space-y-6">
      {confirmDialog}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            {t("nav.waitlist", "Waitlist")}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t("waitlist.subtitle", "Patients waiting for an opening that suits them.")}
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-brand-500 px-4 py-2.5 text-sm font-medium text-white shadow-theme-xs transition-colors hover:bg-brand-600"
          >
            <PlusIcon className="h-3 w-3 fill-current" />
            <span>{t("waitlist.createButton", "Add to waitlist")}</span>
          </button>
        )}
      </div>

      <WaitlistFilters
        status={status}
        doctorId={filters.doctor_id}
        date={filters.date}
        search={filters.search}
        sort={sort}
        onStatusChange={(next) => setFilter("status", next)}
        onDoctorChange={(doctorId) => setFilter("doctor_id", doctorId)}
        onDateChange={(date) => setFilter("date", date)}
        onSearchChange={(search) => setFilter("search", search)}
        onSortChange={(next) => setFilter("sort", next)}
      />

      {loadError && (
        <ErrorState
          message={
            loadError instanceof ApiError
              ? loadError.message
              : t("waitlist.loadError", "Could not load the waitlist.")
          }
          statusCode={loadError instanceof ApiError ? loadError.status : undefined}
          onRetry={() => {
            void entriesQuery.refetch();
          }}
        />
      )}

      {!loadError && (
        <WaitlistTable
          entries={entriesQuery.data?.items ?? []}
          meta={entriesQuery.data?.meta ?? null}
          isLoading={entriesQuery.isLoading}
          filtered={filtered}
          onPageChange={(page) => setFilter("page", page)}
          onPerPageChange={(perPage) => setFilter("per_page", perPage)}
          onEdit={(entry) => {
            setEditing(entry);
            setIsModalOpen(true);
          }}
          onRemove={handleRemove}
          onCreate={canManage ? openCreate : undefined}
        />
      )}

      <WaitlistEntryModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        entry={editing}
      />
    </div>
  );
}

export default function WaitlistPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6">
          <TableSkeleton rows={8} columns={6} />
        </div>
      }
    >
      <WaitlistPageContent />
    </Suspense>
  );
}
