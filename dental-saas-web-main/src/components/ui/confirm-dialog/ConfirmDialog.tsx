"use client";

import React, { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import Button from "@/components/ui/button/Button";
import { useLocale } from "@/hooks";

export const dangerButtonClassName = "!bg-error-500 hover:!bg-error-600 active:!bg-error-700 disabled:!bg-error-300";

/** Centered dialog above everything, including the side form panels it may be opened from. */
const DIALOG_Z_INDEX = 100100;

export function ConfirmDialog({
  open,
  title,
  warning,
  confirmLabel,
  busy,
  confirmDisabled,
  tone = "danger",
  onConfirm,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  warning?: string;
  confirmLabel: string;
  busy?: boolean;
  confirmDisabled?: boolean;
  tone?: "danger" | "primary";
  onConfirm: () => void;
  onClose: () => void;
  children?: React.ReactNode;
}) {
  const { t } = useLocale();
  const titleId = useId();
  const actionsRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const busyRef = useRef(busy);
  busyRef.current = busy;

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Focus Cancel unless the content focused its own field (e.g. a reason textarea).
    const frame = window.requestAnimationFrame(() => {
      if (!document.activeElement?.closest("[data-confirm-dialog]")) {
        actionsRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
      }
    });
    // Capture phase so Escape closes only this dialog, not a form panel underneath.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      if (!busyRef.current) onCloseRef.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = overflow;
      if (previous?.isConnected) previous.focus();
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 flex items-center justify-center bg-gray-900/50 p-4 backdrop-blur-[2px]"
      style={{ zIndex: DIALOG_Z_INDEX }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-confirm-dialog
        className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-5 shadow-theme-xl sm:p-6 dark:border-gray-800 dark:bg-gray-900"
      >
        <h3 id={titleId} className="text-lg font-semibold text-gray-800 dark:text-white">
          {title}
        </h3>
        {warning ? <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">{warning}</p> : null}
        {children}
        <div ref={actionsRef} className="mt-6 flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>
            {t("common.cancel", "Cancel")}
          </Button>
          <Button
            size="sm"
            onClick={onConfirm}
            disabled={busy || confirmDisabled}
            className={tone === "danger" ? dangerButtonClassName : undefined}
          >
            {busy ? t("platformAdmin.working", "Working...") : confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
