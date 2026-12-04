"use client";

import React from "react";
import { PaginationMeta } from "@/types";
import Pagination from "@/components/tables/Pagination";
import { EmptyState } from "./EmptyState";
import { TableSkeleton } from "./LoadingSkeleton";
import { useLocale } from "@/context/LocaleContext";
import { SelectMenu } from "@/components/form/SelectMenu";

export interface Column<T> {
  header: string;
  accessorKey?: keyof T;
  cell?: (item: T) => React.ReactNode;
  className?: string;
  sortable?: boolean;
  sortKey?: string;
}

export type SortDirection = "asc" | "desc";

interface DataTableProps<T> {
  columns: Column<T>[];
  data: T[];
  meta?: PaginationMeta | null;
  isLoading?: boolean;
  onPageChange?: (page: number) => void;
  onPerPageChange?: (perPage: number) => void;
  emptyTitle: string;
  emptyDescription?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  keyExtractor?: (item: T, index: number) => string | number;
  toolbar?: React.ReactNode;
  sortColumn?: string | null;
  sortDirection?: SortDirection;
  onSort?: (sortKey: string) => void;
  isRowSelected?: (item: T) => boolean;
  renderExpandedRow?: (item: T) => React.ReactNode;
  isRowExpanded?: (item: T) => boolean;
  onRowClick?: (item: T) => void;
}

function SortIndicator({
  active,
  direction,
}: {
  active: boolean;
  direction?: SortDirection;
}) {
  return (
    <span
      className={`ms-1 inline-flex flex-col gap-0.5 align-middle ${active ? "text-white" : "text-white/50"}`}
      aria-hidden
    >
      <svg width="8" height="5" viewBox="0 0 8 5" fill="currentColor" className={active && direction === "asc" ? "opacity-100" : "opacity-40"}>
        <path d="M4 0L7.464 4.5H0.536L4 0Z" />
      </svg>
      <svg width="8" height="5" viewBox="0 0 8 5" fill="currentColor" className={active && direction === "desc" ? "opacity-100" : "opacity-40"}>
        <path d="M4 5L0.536 0.5H7.464L4 5Z" />
      </svg>
    </span>
  );
}

export function DataTable<T>({
  columns,
  data,
  meta,
  isLoading = false,
  onPageChange,
  onPerPageChange,
  emptyTitle,
  emptyDescription,
  emptyActionLabel,
  onEmptyAction,
  keyExtractor,
  toolbar,
  sortColumn,
  sortDirection = "asc",
  onSort,
  isRowSelected,
  renderExpandedRow,
  isRowExpanded,
  onRowClick,
}: DataTableProps<T>) {
  const { t } = useLocale();

  if (isLoading) {
    return (
      <div className="space-y-4">
        {toolbar}
        <div className="dental-table-shell overflow-hidden">
          <TableSkeleton rows={meta?.per_page || 5} columns={columns.length} />
        </div>
      </div>
    );
  }

  if (!data || data.length === 0) {
    return (
      <div className="space-y-4">
        {toolbar}
        <EmptyState
          title={emptyTitle}
          description={emptyDescription}
          actionLabel={emptyActionLabel}
          onAction={onEmptyAction}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {toolbar}

      <div className="dental-table-shell">
        <div className="max-w-full overflow-x-auto custom-scrollbar">
          <table className="dental-table">
            <thead className="dental-table-head">
              <tr>
                {columns.map((col, idx) => {
                  const sortKey = col.sortKey ?? String(col.accessorKey ?? idx);
                  const isSortActive = sortColumn === sortKey;

                  return (
                    <th key={idx} className={`dental-table-th ${col.className || ""}`}>
                      {col.sortable && onSort ? (
                        <button
                          type="button"
                          onClick={() => onSort(sortKey)}
                          className="inline-flex items-center gap-0.5 text-white hover:text-white/90 transition-colors duration-150"
                        >
                          {col.header}
                          <SortIndicator active={isSortActive} direction={sortDirection} />
                        </button>
                      ) : (
                        col.header
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {data.map((item, rowIdx) => {
                const itemObj = item as Record<string, unknown>;
                const rowKey = keyExtractor
                  ? keyExtractor(item, rowIdx)
                  : (itemObj.id as string | number) || rowIdx;
                const selected = isRowSelected?.(item);
                const expanded = isRowExpanded?.(item);

                return (
                  <React.Fragment key={rowKey}>
                    <tr
                      className={`dental-table-row ${rowIdx % 2 === 1 ? "dental-table-row-alt" : ""} ${selected ? "dental-table-row-selected" : ""} ${onRowClick ? "cursor-pointer" : ""}`}
                      onClick={onRowClick ? () => onRowClick(item) : undefined}
                    >
                      {columns.map((col, colIdx) => (
                        <td key={colIdx} className={`dental-table-td ${col.className || ""}`}>
                          {col.cell
                            ? col.cell(item)
                            : col.accessorKey
                              ? String(itemObj[col.accessorKey as string] ?? "")
                              : null}
                        </td>
                      ))}
                    </tr>
                    {expanded && renderExpandedRow ? (
                      <tr className="dental-table-nested">
                        <td colSpan={columns.length} className="px-4 py-3">
                          {renderExpandedRow(item)}
                        </td>
                      </tr>
                    ) : null}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        {meta && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-gray-200 bg-surface px-5 py-3 dark:border-gray-800 dark:bg-gray-900 text-xs text-gray-500">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-gray-500">
                {t("common.showingResults", "Showing")} {data.length} {t("common.of", "of")}{" "}
                {meta.total} {t("common.results", "results")}
              </span>
              {onPerPageChange && (
                <div className="flex items-center gap-1.5">
                  <span>{t("common.perPage", "Per page")}:</span>
                  <SelectMenu
                    value={String(meta.per_page)}
                    onChange={(next) => onPerPageChange(Number(next))}
                    aria-label={t("common.perPage", "Per page")}
                    className="h-8 w-auto px-2 text-xs"
                    options={[10, 15, 25, 50, 100].map((count) => ({
                      value: String(count),
                      label: String(count),
                    }))}
                  />
                </div>
              )}
            </div>

            {onPageChange && meta.last_page > 1 && (
              <Pagination
                currentPage={meta.current_page}
                totalPages={meta.last_page}
                onPageChange={onPageChange}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
