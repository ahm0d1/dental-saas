"use client";

import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSyncExternalStore } from "react";
import { useLocale } from "@/hooks";
import { FORM_PANEL_EDGE, contentClassName, layoutPanels, preferredWidthFromClassName, wantsFillLayout } from "./layout";
import {
  closeTopFormPanel,
  getFormPanelServerSnapshot,
  getFormPanelSnapshot,
  registerFormPanel,
  subscribeFormPanels,
  unregisterFormPanel,
  updateFormPanel,
  type PanelPhase,
} from "./store";

export type FormPanelStep = {
  label: string;
};

export type FormPanelProps = {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  title?: React.ReactNode;
  description?: React.ReactNode;
  footer?: React.ReactNode;
  /** Extra classes for the scrollable body. `max-w-*` chooses the preferred width. */
  className?: string;
  /** Preferred width in pixels. Wins over a width inferred from `className`. */
  width?: number;
  showCloseButton?: boolean;
  /** Disables dismiss actions while a submit is in flight. */
  busy?: boolean;
  steps?: FormPanelStep[];
  stepIndex?: number;
  /** `fill` pins an internal footer. `scroll` scrolls the whole body. */
  contentLayout?: "scroll" | "fill";
  fullscreen?: boolean;
};

const EXIT_MS = 280;

function shouldAnimateExit(): boolean {
  if (typeof process !== "undefined" && process.env.VITEST) return false;
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function CloseGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M7 7l10 10M17 7L7 17"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function FormPanelActions({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center justify-end gap-3">{children}</div>;
}

export const FormPanel: React.FC<FormPanelProps> = ({
  isOpen,
  onClose,
  children,
  title,
  description,
  footer,
  className,
  width,
  showCloseButton = true,
  busy = false,
  steps,
  stepIndex = 0,
  contentLayout,
  fullscreen = false,
}) => {
  const reactId = useId();
  const panelId = `form-panel-${reactId.replace(/:/g, "")}`;
  const titleId = `${panelId}-title`;
  const { t } = useLocale();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const panelRef = useRef<HTMLElement>(null);
  const [mounted, setMounted] = useState(isOpen);
  const [phase, setPhase] = useState<PanelPhase>(isOpen ? "open" : "closing");
  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;
  const mountedRef = useRef(mounted);
  mountedRef.current = mounted;

  const snapshot = useSyncExternalStore(subscribeFormPanels, getFormPanelSnapshot, getFormPanelServerSnapshot);
  const preferredWidth = fullscreen ? snapshot.viewport : preferredWidthFromClassName(className, width);

  useLayoutEffect(() => {
    if (isOpen) {
      setMounted(true);
      setPhase("open");
      return;
    }
    if (!mountedRef.current) return;
    if (!shouldAnimateExit()) {
      setMounted(false);
      return;
    }
    setPhase("closing");
  }, [isOpen]);

  useEffect(() => {
    if (phase !== "closing") return;
    const timer = window.setTimeout(() => {
      if (!isOpenRef.current) setMounted(false);
    }, EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useLayoutEffect(() => {
    if (!mounted) return;
    registerFormPanel(panelId, preferredWidth);
    return () => unregisterFormPanel(panelId);
  }, [mounted, panelId]);

  useLayoutEffect(() => {
    if (!mounted) return;
    updateFormPanel(panelId, {
      preferredWidth,
      busy,
      phase,
      fullscreen,
      onClose: () => onCloseRef.current(),
    });
  }, [mounted, panelId, preferredWidth, busy, phase, fullscreen]);

  const placement = layoutPanels(
    snapshot.panels.map((panel) => ({
      id: panel.id,
      preferredWidth: panel.preferredWidth,
      fullscreen: panel.fullscreen,
    })),
    snapshot.viewport
  ).find((panel) => panel.id === panelId);

  const index = snapshot.panels.findIndex((panel) => panel.id === panelId);
  let topOpenIndex = -1;
  snapshot.panels.forEach((panel, panelIndex) => {
    if (panel.phase === "open") topOpenIndex = panelIndex;
  });
  const isTopOpen = index === topOpenIndex;
  const interactive = placement
    ? placement.mode === "side"
      ? phase === "open"
      : isTopOpen
    : false;
  const ready = Boolean(mounted && placement);

  useEffect(() => {
    if (!ready || (typeof process !== "undefined" && process.env.VITEST)) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const frame = window.requestAnimationFrame(() => {
      if (isOpenRef.current) panelRef.current?.focus();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      if (previous?.isConnected) previous.focus();
    };
  }, [ready]);

  useEffect(() => {
    if (!isTopOpen || phase !== "open") return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || busy) return;
      event.stopPropagation();
      onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isTopOpen, phase, busy]);

  if (!ready || !placement) return null;

  const showBack = placement.mode === "stack" && index > 0 && phase === "open";
  const hasHeading = Boolean(title || description || (steps && steps.length > 0) || showBack);
  const fill = contentLayout === "fill" || (contentLayout !== "scroll" && wantsFillLayout(className));
  const innerClass = contentClassName(className);
  const hasOwnPadding = /\b(?:p|px|py|pt|pb|ps|pe)-\d/.test(innerClass);
  const bodyPadding = !fill && !hasOwnPadding && hasHeading ? "px-6 py-5" : "";
  const allClosing = snapshot.panels.every((panel) => panel.phase === "closing");
  const closeLabel = t("common.closeModal", "Close modal");

  const dismiss = () => {
    if (busy || phase !== "open") return;
    onCloseRef.current();
  };

  const closeButton = showCloseButton ? (
    <button
      type="button"
      onClick={dismiss}
      disabled={busy}
      aria-label={closeLabel}
      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-gray-800 dark:hover:text-white"
    >
      <CloseGlyph />
    </button>
  ) : null;

  const panel = (
    <>
      {index === 0 && (
        <div
          className="form-panel-backdrop fixed inset-0 bg-gray-900/40"
          data-state={allClosing ? "closing" : "open"}
          onClick={() => closeTopFormPanel()}
        />
      )}
      <aside
        ref={panelRef}
        id={panelId}
        role="dialog"
        aria-modal={isTopOpen && phase === "open"}
        aria-labelledby={title ? titleId : undefined}
        aria-hidden={phase === "closing" || (placement.mode === "stack" && !interactive) ? true : undefined}
        inert={phase === "closing" || (placement.mode === "stack" && !interactive) ? true : undefined}
        tabIndex={-1}
        data-form-panel=""
        data-state={phase === "closing" ? "closing" : "open"}
        data-mode={placement.mode}
        className="form-panel fixed flex max-w-full flex-col bg-white text-gray-800 outline-none dark:bg-gray-900 dark:text-white"
        style={{
          width: placement.width,
          insetInlineEnd: placement.insetInlineEnd,
          top: placement.mode === "side" ? FORM_PANEL_EDGE : 0,
          bottom: placement.mode === "side" ? FORM_PANEL_EDGE : 0,
          zIndex: 100001 + Math.max(index, 0),
          pointerEvents: interactive ? "auto" : "none",
        }}
        onAnimationEnd={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.animationName !== "form-panel-out") return;
          if (!isOpenRef.current) setMounted(false);
        }}
      >
        {hasHeading ? (
          <header className="shrink-0 border-b border-gray-100 px-5 py-4 dark:border-gray-800 sm:px-6">
            <div className="flex items-start gap-3">
              {showBack ? (
                <button
                  type="button"
                  onClick={dismiss}
                  disabled={busy}
                  aria-label={t("common.back", "Back")}
                  className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800 disabled:opacity-40 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white"
                >
                  <svg className="h-5 w-5 rtl:rotate-180" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path d="M12.5 4.5 7 10l5.5 5.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              ) : null}
              <div className="min-w-0 flex-1">
                {title ? (
                  <h2 id={titleId} className="truncate text-lg font-semibold tracking-tight text-gray-900 dark:text-white">
                    {title}
                  </h2>
                ) : (
                  <span id={titleId} className="sr-only">
                    {closeLabel}
                  </span>
                )}
                {description ? (
                  <p className="mt-1 text-sm leading-5 text-gray-500 dark:text-gray-400">{description}</p>
                ) : null}
                {steps && steps.length > 0 ? (
                  <ol className="mt-4 flex gap-2">
                    {steps.map((step, stepNumber) => {
                      const current = stepNumber === stepIndex;
                      const done = stepNumber < stepIndex;
                      return (
                        <li key={`${step.label}-${stepNumber}`} className="min-w-0 flex-1" aria-current={current ? "step" : undefined}>
                          <div
                            className={`h-1 rounded-full ${done || current ? "bg-brand-500" : "bg-gray-200 dark:bg-gray-700"}`}
                          />
                          <span
                            className={`mt-1.5 block truncate text-[11px] font-medium ${
                              current ? "text-brand-700 dark:text-brand-200" : "text-gray-400 dark:text-gray-500"
                            }`}
                          >
                            {step.label}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                ) : null}
              </div>
              {closeButton}
            </div>
          </header>
        ) : (
          closeButton && <div className="absolute top-3 end-3 z-10 sm:top-4 sm:end-4">{closeButton}</div>
        )}
        {busy ? (
          <div className="form-panel-busy-bar" aria-hidden="true">
            <span />
          </div>
        ) : null}
        <div
          data-panel-body=""
          className={
            fill
              ? `flex min-h-0 flex-1 flex-col overflow-hidden ${innerClass}`
              : `custom-scrollbar min-h-0 flex-1 overflow-y-auto ${bodyPadding} ${innerClass}`
          }
        >
          {children}
        </div>
        {footer ? (
          <footer className="shrink-0 border-t border-gray-100 bg-white px-5 py-4 dark:border-gray-800 dark:bg-gray-900 sm:px-6">
            {footer}
          </footer>
        ) : null}
      </aside>
    </>
  );

  return createPortal(panel, document.body);
};
