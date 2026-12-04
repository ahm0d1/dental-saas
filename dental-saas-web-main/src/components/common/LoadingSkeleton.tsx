"use client";

import React from "react";

export const TableSkeleton: React.FC<{ rows?: number; columns?: number }> = ({
  rows = 5,
  columns = 4,
}) => {
  return (
    <div className="w-full animate-pulse overflow-hidden rounded-[10px] shadow-theme-xs">
      <div className="flex gap-4 bg-brand-500/90 px-5 py-3.5 dark:bg-brand-600/90">
        {Array.from({ length: columns }).map((_, cIdx) => (
          <div
            key={cIdx}
            className={`h-4 rounded bg-white/25 ${cIdx === 0 ? "w-1/4" : "flex-1"}`}
          />
        ))}
      </div>
      {Array.from({ length: rows }).map((_, rIdx) => (
        <div
          key={rIdx}
          className={`flex items-center gap-4 px-5 py-4 ${
            rIdx % 2 === 1 ? "bg-background dark:bg-gray-900/70" : "bg-surface dark:bg-gray-900"
          }`}
        >
          {Array.from({ length: columns }).map((_, cIdx) => (
            <div
              key={cIdx}
              className={`h-4 rounded bg-gray-200/80 dark:bg-gray-800/60 ${
                cIdx === 0 ? "w-1/4" : "flex-1"
              }`}
            />
          ))}
        </div>
      ))}
    </div>
  );
};

export const CardSkeleton: React.FC = () => {
  return (
    <div className="p-6 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl animate-pulse space-y-3">
      <div className="h-6 bg-gray-200 dark:bg-gray-800 rounded w-1/2"></div>
      <div className="h-4 bg-gray-100 dark:bg-gray-800/60 rounded w-3/4"></div>
      <div className="h-4 bg-gray-100 dark:bg-gray-800/60 rounded w-2/3"></div>
    </div>
  );
};
