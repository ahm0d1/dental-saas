"use client";

import React from "react";

export type NavTabItem = {
  id: string;
  label: React.ReactNode;
  icon?: React.ReactNode;
};

type NavTabsProps = {
  tabs: NavTabItem[];
  activeId: string;
  onChange: (id: string) => void;
  className?: string;
  ariaLabel?: string;
};

export function NavTabs({
  tabs,
  activeId,
  onChange,
  className = "",
  ariaLabel = "Tabs",
}: NavTabsProps) {
  return (
    <div className={`dental-tab-nav ${className}`}>
      <nav className="-mb-px flex flex-wrap gap-x-8 gap-y-2" aria-label={ariaLabel}>
        {tabs.map((tab) => {
          const isActive = tab.id === activeId;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChange(tab.id)}
              className={`dental-tab inline-flex items-center gap-2 ${
                isActive ? "dental-tab-active" : ""
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {isActive && (
                <span
                  className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-brand-500 transition-opacity duration-150 dark:bg-blue-light-400"
                  aria-hidden
                />
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
