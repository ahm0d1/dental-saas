"use client";

import React from "react";
import { Column, DataTable } from "@/components/common/DataTable";
import { useLocale } from "@/hooks";
import { TrashBinIcon } from "@/icons";
import { CashMovement } from "../types";

interface CashMovementsSectionProps {
  movements: CashMovement[];
  isLoading: boolean;
  canCreate: boolean;
  canDelete: boolean;
  /** New rows are stamped on current_business_date, so add is offered only for that open day. */
  businessDate: string;
  currentBusinessDate: string;
  dayIsOpen: boolean;
  onCreate: () => void;
  onDelete: (movement: CashMovement) => void;
}

export function CashMovementsSection({
  movements,
  isLoading,
  canCreate,
  canDelete,
  businessDate,
  currentBusinessDate,
  dayIsOpen,
  onCreate,
  onDelete,
}: CashMovementsSectionProps) {
  const { t, formatCurrency } = useLocale();
  const showAdd = canCreate && dayIsOpen && businessDate === currentBusinessDate;
  const format = (value: string) =>
    formatCurrency(value, "EGP", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const columns: Column<CashMovement>[] = [
    {
      header: t("treasury.movementType", "Movement type"),
      cell: (row) => t(`treasury.movementTypes.${row.type}`, row.type),
    },
    {
      header: t("treasury.amount", "Amount"),
      cell: (row) => format(row.amount),
    },
    {
      header: t("treasury.inAmount", "In"),
      cell: (row) => (row.direction === "in" ? t("treasury.inAmount", "In") : t("treasury.outAmount", "Out")),
    },
    {
      header: t("treasury.notes", "Notes"),
      cell: (row) => row.notes?.trim() || "—",
    },
    {
      header: t("treasury.user", "User"),
      cell: (row) => row.created_by?.name ?? "—",
    },
    ...(canDelete
      ? [
          {
            header: t("common.actions", "Actions"),
            className: "text-end",
            cell: (row: CashMovement) => (
              <button
                type="button"
                onClick={() => onDelete(row)}
                className="rounded-lg p-2 text-rose-600 hover:bg-rose-50"
                aria-label={t("common.delete", "Delete")}
              >
                <TrashBinIcon className="h-5 w-5 fill-current" />
              </button>
            ),
          } satisfies Column<CashMovement>,
        ]
      : []),
  ];

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{t("treasury.movements", "Cash movements")}</h2>
        {showAdd && (
          <button type="button" onClick={onCreate} className="rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white">
            {t("treasury.addMovement", "Add movement")}
          </button>
        )}
      </div>
      <DataTable
        columns={columns}
        data={movements}
        isLoading={isLoading}
        keyExtractor={(row) => row.id}
        emptyTitle={t("treasury.noMovements", "No cash movements for this day.")}
      />
    </section>
  );
}
