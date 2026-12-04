"use client";

import React from "react";
import { useLocale } from "@/context/LocaleContext";

type PaginationProps = {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
};

const Pagination: React.FC<PaginationProps> = ({
  currentPage,
  totalPages,
  onPageChange,
}) => {
  const { t } = useLocale();

  if (totalPages <= 1) return null;

  const maxButtons = Math.min(5, totalPages);
  let startPage = Math.max(1, currentPage - Math.floor(maxButtons / 2));
  let endPage = startPage + maxButtons - 1;

  if (endPage > totalPages) {
    endPage = totalPages;
    startPage = Math.max(1, endPage - maxButtons + 1);
  }

  const pagesAroundCurrent: number[] = [];
  for (let i = startPage; i <= endPage; i++) {
    pagesAroundCurrent.push(i);
  }

  const navBtn =
    "inline-flex h-9 items-center justify-center rounded-lg px-3 text-sm font-medium text-gray-600 transition-colors duration-150 hover:bg-blue-light-50 hover:text-brand-500 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-400 dark:hover:bg-white/[0.05] dark:hover:text-blue-light-300";

  const pageBtn = (active: boolean) =>
    active
      ? "inline-flex h-9 min-w-9 items-center justify-center rounded-lg bg-brand-50 px-2 text-sm font-semibold text-brand-600 dark:bg-brand-500/15 dark:text-blue-light-300"
      : "inline-flex h-9 min-w-9 items-center justify-center rounded-lg px-2 text-sm font-medium text-gray-600 transition-colors duration-150 hover:bg-blue-light-50 hover:text-brand-500 dark:text-gray-400 dark:hover:bg-white/[0.05]";

  return (
    <nav
      aria-label={t("common.paginationNav", "Pagination Navigation")}
      className="flex items-center gap-1"
    >
      <button
        onClick={() => onPageChange(currentPage - 1)}
        disabled={currentPage <= 1}
        aria-label={t("common.previous", "Previous")}
        className={navBtn}
      >
        <span className="inline-block rtl:rotate-180"></span> {t("common.previous", "Previous")}
      </button>

      <div className="flex items-center gap-0.5 mx-1">
        {startPage > 1 && (
          <>
            <button
              type="button"
              onClick={() => onPageChange(1)}
              className={pageBtn(false)}
              aria-label={t("common.pageNumber", "Page {page}").replace("{page}", "1")}
            >
              1
            </button>
            {startPage > 2 && <span className="px-1 text-gray-400">…</span>}
          </>
        )}

        {pagesAroundCurrent.map((page) => (
          <button
            key={page}
            type="button"
            onClick={() => onPageChange(page)}
            aria-label={t("common.pageNumber", "Page {page}").replace("{page}", String(page))}
            aria-current={currentPage === page ? "page" : undefined}
            className={pageBtn(currentPage === page)}
          >
            {page}
          </button>
        ))}

        {endPage < totalPages && (
          <>
            {endPage < totalPages - 1 && <span className="px-1 text-gray-400">…</span>}
            <button
              type="button"
              onClick={() => onPageChange(totalPages)}
              className={pageBtn(false)}
              aria-label={t("common.pageNumber", "Page {page}").replace("{page}", String(totalPages))}
            >
              {totalPages}
            </button>
          </>
        )}
      </div>

      <button
        onClick={() => onPageChange(currentPage + 1)}
        disabled={currentPage >= totalPages}
        aria-label={t("common.next", "Next")}
        className={navBtn}
      >
        {t("common.next", "Next")} <span className="inline-block rtl:rotate-180"></span>
      </button>
    </nav>
  );
};

export default Pagination;
