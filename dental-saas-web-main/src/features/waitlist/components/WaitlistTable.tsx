"use client";

import React from "react";
import { DataTable, Column } from "@/components/common/DataTable";
import { PersonCell } from "@/components/common/PersonCell";
import { TableIconButton } from "@/components/common/TableIconButton";
import { useCan, useLocale } from "@/hooks";
import { PaginationMeta } from "@/types";
import { PencilIcon, TrashBinIcon } from "@/icons";
import { pickLocalizedTreatmentName } from "@/features/treatments/utils/localizedTreatmentName";
import { WaitlistEntry } from "../types";
import { waitlistDatesLabel, waitlistTimeLabel } from "../utils/waitlistDisplay";

interface WaitlistTableProps {
  entries: WaitlistEntry[];
  meta?: PaginationMeta | null;
  isLoading?: boolean;
  filtered?: boolean;
  onPageChange: (page: number) => void;
  onPerPageChange: (perPage: number) => void;
  onEdit: (entry: WaitlistEntry) => void;
  onRemove: (entry: WaitlistEntry) => void;
  onCreate?: () => void;
}

function dash() {
  return <span className="text-gray-400">—</span>;
}

export function WaitlistTable({
  entries,
  meta,
  isLoading = false,
  filtered = false,
  onPageChange,
  onPerPageChange,
  onEdit,
  onRemove,
  onCreate,
}: WaitlistTableProps) {
  const { t, locale, formatDateTime } = useLocale();
  const canManage = useCan("waitlist:manage");

  const columns: Column<WaitlistEntry>[] = [
    {
      header: t("waitlist.patient", "Patient"),
      cell: (entry) => (
        <PersonCell
          name={entry.patient.full_name}
          subtitle={entry.patient.phone || undefined}
          href={`/patients/${entry.patient.id}`}
        />
      ),
    },
    {
      header: t("waitlist.dates", "Dates"),
      cell: (entry) => (
        <div className="flex flex-wrap items-center gap-2">
          <span>{waitlistDatesLabel(entry, locale, t)}</span>
          {entry.is_expired && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
              {t("waitlist.statusExpired", "Expired")}
            </span>
          )}
          {entry.status === "booked" && (
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
              {t("waitlist.statusBooked", "Booked")}
            </span>
          )}
          {entry.status === "removed" && (
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700 dark:bg-gray-800 dark:text-gray-300">
              {t("waitlist.statusRemoved", "Removed")}
            </span>
          )}
        </div>
      ),
    },
    {
      header: t("waitlist.period", "Preferred time"),
      cell: (entry) =>
        entry.time_from ? <span dir="ltr">{waitlistTimeLabel(entry, locale, t)}</span> : waitlistTimeLabel(entry, locale, t),
    },
    {
      header: t("waitlist.preferredDoctor", "Preferred doctor"),
      cell: (entry) => entry.preferred_doctor?.name || dash(),
    },
    {
      header: t("waitlist.service", "Service"),
      cell: (entry) =>
        entry.treatment ? pickLocalizedTreatmentName(entry.treatment, locale) : dash(),
    },
    {
      header: t("waitlist.duration", "Duration (minutes)"),
      cell: (entry) => (
        <span dir="ltr">
          {t("waitlist.minutes", "{count} min").replace("{count}", String(entry.duration_minutes))}
        </span>
      ),
    },
    {
      header: t("waitlist.notes", "Notes"),
      cell: (entry) =>
        entry.notes ? (
          <span className="line-clamp-2 max-w-xs text-gray-700 dark:text-gray-200">{entry.notes}</span>
        ) : (
          dash()
        ),
    },
    {
      header: t("waitlist.createdAt", "Added"),
      cell: (entry) => formatDateTime(entry.created_at),
    },
  ];

  if (canManage) {
    columns.push({
      header: t("common.actions", "Actions"),
      className: "text-end",
      cell: (entry) => (
        <div className="flex items-center justify-end gap-1">
          {entry.status === "waiting" && (
            <TableIconButton
              aria-label={t("common.edit", "Edit")}
              title={t("common.edit", "Edit")}
              onClick={() => onEdit(entry)}
            >
              <PencilIcon className="h-5 w-5 fill-current" />
            </TableIconButton>
          )}
          {entry.status !== "booked" && (
            <TableIconButton
              variant="danger"
              aria-label={t("waitlist.remove", "Remove")}
              title={t("waitlist.remove", "Remove")}
              onClick={() => onRemove(entry)}
            >
              <TrashBinIcon className="h-5 w-5 fill-current" />
            </TableIconButton>
          )}
        </div>
      ),
    });
  }

  return (
    <DataTable
      columns={columns}
      data={entries}
      meta={meta}
      isLoading={isLoading}
      onPageChange={onPageChange}
      onPerPageChange={onPerPageChange}
      emptyTitle={t("waitlist.emptyTitle", "No one is waiting")}
      emptyDescription={
        filtered
          ? t("waitlist.emptyFilteredDescription", "No entries match these filters.")
          : t("waitlist.emptyDescription", "Add a patient who needs a later opening.")
      }
      emptyActionLabel={onCreate ? t("waitlist.createButton", "Add to waitlist") : undefined}
      onEmptyAction={onCreate}
    />
  );
}
