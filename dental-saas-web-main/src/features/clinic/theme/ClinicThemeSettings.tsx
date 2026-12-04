"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale, useRole, useToast } from "@/hooks";
import { ChevronDownIcon } from "@/icons";
import { ApiError } from "@/lib/api";
import { ClinicThemeId } from "@/types/clinicTheme";
import { CLINIC_THEMES, DEFAULT_CLINIC_THEME_ID } from "./clinicThemes";
import { useClinicTheme } from "./ClinicThemeProvider";

interface ClinicThemeSettingsProps {
  collapsed?: boolean;
}

interface PaletteSwatchProps {
  primary: string;
  secondary: string;
  accent: string;
  size?: "sm" | "md";
}

function PaletteSwatch({ primary, secondary, accent, size = "md" }: PaletteSwatchProps) {
  const dot = size === "sm" ? "h-3.5 w-3.5" : "h-[18px] w-[18px]";
  const overlap = size === "sm" ? "-ms-1.5" : "-ms-2";

  return (
    <span className="inline-flex shrink-0 items-center drop-shadow-[0_1px_1px_rgba(15,23,42,0.18)]" aria-hidden>
      <span className={`relative z-30 rounded-full ring-2 ring-(--clinic-sidebar) ${dot}`} style={{ backgroundColor: primary }} />
      <span className={`relative z-20 rounded-full ring-2 ring-(--clinic-sidebar) ${overlap} ${dot}`} style={{ backgroundColor: secondary }} />
      <span className={`relative z-10 rounded-full ring-2 ring-(--clinic-sidebar) ${overlap} ${dot}`} style={{ backgroundColor: accent }} />
    </span>
  );
}

export const ClinicThemeSettings: React.FC<ClinicThemeSettingsProps> = ({ collapsed = false }) => {
  const { isOwner } = useRole();
  const { isRTL, t } = useLocale();
  const { toast } = useToast();
  const { themeId, isSaving, selectTheme } = useClinicTheme();
  const activeThemeId = themeId ?? DEFAULT_CLINIC_THEME_ID;
  const activeTheme = CLINIC_THEMES.find((theme) => theme.id === activeThemeId) ?? CLINIC_THEMES[0];
  const [open, setOpen] = useState(false);
  const [flyout, setFlyout] = useState<{ top: number; left: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOpen(false);
  }, [collapsed]);

  useEffect(() => {
    if (!open) return;

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };

    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !collapsed || !triggerRef.current) {
      setFlyout(null);
      return;
    }

    const place = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = 240;
      const height = 200;
      const gap = 10;
      let top = rect.top + rect.height / 2 - height / 2;
      top = Math.min(Math.max(12, top), window.innerHeight - height - 12);
      const left = isRTL ? rect.left - width - gap : rect.right + gap;
      setFlyout({ top, left });
    };

    place();
    window.addEventListener("resize", place);
    document.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      document.removeEventListener("scroll", place, true);
    };
  }, [open, collapsed, isRTL]);

  if (!isOwner || !activeTheme) return null;

  const activeName = t(activeTheme.nameKey, activeTheme.defaultName);
  const groupLabel = t("dashboard.theme.group", "Colors");

  const handleSelect = async (nextThemeId: ClinicThemeId) => {
    if (nextThemeId === activeThemeId) {
      setOpen(false);
      return;
    }
    if (isSaving) return;
    try {
      await selectTheme(nextThemeId);
      setOpen(false);
      toast.success(t("dashboard.theme.saveSuccess", "Clinic theme updated."));
    } catch (error) {
      const message = error instanceof ApiError
        ? error.message
        : t("dashboard.theme.saveError", "Could not save the clinic theme. Please try again.");
      toast.error(message);
    }
  };

  const options = (
    <ul className="grid grid-cols-4 gap-1.5" role="listbox" aria-label={groupLabel}>
      {CLINIC_THEMES.map((theme) => {
        const selected = activeThemeId === theme.id;
        const name = t(theme.nameKey, theme.defaultName);
        return (
          <li key={theme.id}>
            <button
              type="button"
              role="option"
              aria-selected={selected}
              aria-label={name}
              title={name}
              disabled={isSaving && !selected}
              onClick={() => {
                void handleSelect(theme.id);
              }}
              className={`flex h-10 w-full items-center justify-center rounded-lg transition-colors disabled:opacity-60 ${
                collapsed
                  ? selected
                    ? "bg-brand-50 ring-2 ring-brand-500 dark:bg-brand-500/15"
                    : "hover:bg-gray-50 dark:hover:bg-white/5"
                  : selected
                    ? "bg-(--clinic-sidebar-active) ring-2 ring-(--clinic-sidebar-active-foreground)/50"
                    : "hover:bg-(--clinic-sidebar-hover)"
              }`}
            >
              <PaletteSwatch primary={theme.primary} secondary={theme.secondary} accent={theme.accent} />
            </button>
          </li>
        );
      })}
    </ul>
  );

  const flyoutPanel = collapsed && open && flyout
    ? createPortal(
        <div
          ref={panelRef}
          style={{ top: flyout.top, left: flyout.left }}
          className="fixed z-[80] w-60 rounded-2xl border border-gray-200 bg-white p-1.5 shadow-theme-lg dark:border-gray-800 dark:bg-gray-900"
        >
          <p className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
            {groupLabel}
          </p>
          {options}
        </div>,
        document.body,
      )
    : null;

  return (
    <div ref={rootRef}>
      {collapsed ? (
        <div className="mb-2 border-t border-(--clinic-sidebar-border)" aria-hidden />
      ) : (
        <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-(--clinic-sidebar-muted)">
          {groupLabel}
        </p>
      )}

      {collapsed ? (
        <button
          ref={triggerRef}
          type="button"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-label={activeName}
          title={activeName}
          onClick={() => setOpen((value) => !value)}
          className={`mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-(--clinic-sidebar-border) bg-(--clinic-sidebar-foreground)/5 transition-colors ${
            open ? "ring-2 ring-(--clinic-sidebar-foreground)/20" : ""
          }`}
        >
          <PaletteSwatch
            primary={activeTheme.primary}
            secondary={activeTheme.secondary}
            accent={activeTheme.accent}
            size="sm"
          />
        </button>
      ) : (
        <div className="overflow-hidden rounded-xl border border-(--clinic-sidebar-border) bg-(--clinic-sidebar-foreground)/5 shadow-theme-xs">
          <button
            ref={triggerRef}
            type="button"
            aria-expanded={open}
            aria-haspopup="listbox"
            aria-label={activeName}
            title={activeName}
            onClick={() => setOpen((value) => !value)}
            className="flex w-full items-center justify-between gap-2.5 px-2.5 py-2.5 text-start text-(--clinic-sidebar-item) transition-colors hover:bg-(--clinic-sidebar-hover)"
          >
            <PaletteSwatch primary={activeTheme.primary} secondary={activeTheme.secondary} accent={activeTheme.accent} />
            <ChevronDownIcon className={`h-4 w-4 shrink-0 text-(--clinic-sidebar-item) transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
          </button>
          {open && (
            <div className="border-t border-(--clinic-sidebar-border) p-1.5">
              {options}
            </div>
          )}
        </div>
      )}
      {flyoutPanel}
    </div>
  );
};
