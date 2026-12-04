"use client";

import React, { useId, useState } from "react";

interface CollapsibleSectionProps {
  title: string;
  badgeCount?: number;
  defaultOpen?: boolean;
  summary?: string;
  children: React.ReactNode;
  className?: string;
}

export const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({
  title,
  badgeCount = 0,
  defaultOpen = false,
  summary,
  children,
  className = "",
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();
  const buttonId = useId();

  return (
    <section className={`rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 ${className}`}>
      <button
        id={buttonId}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start rounded-xl hover:bg-gray-50/80 dark:hover:bg-gray-800/40 transition-colors"
      >
        <span className="flex items-center gap-2 min-w-0">
          <span className="text-sm font-semibold text-gray-800 dark:text-gray-100">{title}</span>
          {badgeCount > 0 && (
            <span className="shrink-0 text-xs font-medium px-2 py-0.5 rounded-full bg-brand-100 dark:bg-brand-950/50 text-brand-700 dark:text-brand-200">
              {badgeCount}
            </span>
          )}
        </span>
        <span
          className={`shrink-0 text-gray-400 transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden
        >
          ▾
        </span>
      </button>
      {!open && summary && (
        <p className="px-4 pb-3 -mt-1 text-xs text-gray-500 dark:text-gray-400 truncate">{summary}</p>
      )}
      <div
        id={panelId}
        role="region"
        aria-labelledby={buttonId}
        hidden={!open}
        className={open ? "px-4 pb-4 pt-0 border-t border-gray-100 dark:border-gray-800" : undefined}
      >
        {open ? children : null}
      </div>
    </section>
  );
};
