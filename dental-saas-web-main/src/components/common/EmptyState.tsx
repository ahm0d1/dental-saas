"use client";

import React from "react";

interface EmptyStateProps {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  actionLabel,
  onAction,
  icon,
}) => {
  return (
    <div className="flex flex-col items-center justify-center p-8 md:p-12 text-center rounded-xl border border-dashed border-gray-200 bg-warm-50/60 dark:border-gray-800 dark:bg-gray-900/50 my-4">
      <div className="flex items-center justify-center w-12 h-12 mb-4 rounded-full bg-blue-light-50 text-blue-light-500 dark:bg-brand-500/15 dark:text-blue-light-400 text-2xl">
        {icon || "📁"}
      </div>
      <h3 className="text-base font-semibold text-gray-800 dark:text-white/90 mb-1">
        {title}
      </h3>
      {description ? (
        <p className="text-sm text-gray-500 dark:text-gray-400 max-w-sm mb-5">
          {description}
        </p>
      ) : null}
      {actionLabel && onAction && (
        <button
          onClick={onAction}
          type="button"
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-brand-500 rounded-lg shadow-theme-xs hover:bg-brand-600 focus:outline-hidden transition-colors"
        >
          <span>+</span>
          <span>{actionLabel}</span>
        </button>
      )}
    </div>
  );
};
