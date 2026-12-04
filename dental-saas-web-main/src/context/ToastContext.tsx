"use client";

import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import { useLocale } from "@/context/LocaleContext";

export type ToastType = "success" | "error" | "warning" | "info";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  durationMs?: number;
  action?: ToastAction;
}

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
  durationMs: number;
  action?: ToastAction;
}

interface ToastContextType {
  toasts: ToastItem[];
  addToast: (message: string, type?: ToastType, options?: ToastOptions) => void;
  removeToast: (id: string) => void;
  toast: {
    success: (message: string, options?: ToastOptions) => void;
    error: (message: string, options?: ToastOptions) => void;
    warning: (message: string, options?: ToastOptions) => void;
    info: (message: string, options?: ToastOptions) => void;
  };
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (message: string, type: ToastType = "info", options?: ToastOptions) => {
      const id = Math.random().toString(36).substring(2, 9);
      const durationMs = options?.durationMs ?? 4000;
      setToasts((prev) => [
        ...prev,
        { id, message, type, durationMs, action: options?.action },
      ]);

      setTimeout(() => {
        removeToast(id);
      }, durationMs);
    },
    [removeToast]
  );

  const toast = useMemo(
    () => ({
      success: (msg: string) => addToast(msg, "success"),
      error: (msg: string) => addToast(msg, "error"),
      warning: (msg: string) => addToast(msg, "warning"),
      info: (msg: string) => addToast(msg, "info"),
    }),
    [addToast]
  );

  const contextValue = useMemo(
    () => ({ toasts, addToast, removeToast, toast }),
    [toasts, addToast, removeToast, toast]
  );

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      <ToastContainer toasts={toasts} onDismiss={removeToast} />
    </ToastContext.Provider>
  );
};

export const useToast = (): ToastContextType => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return context;
};

// Inline Toast Container to render floating toasts
const ToastContainer: React.FC<{
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => {
  const { t: translate } = useLocale();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-5 ltr:right-5 rtl:left-5 z-[99999] flex flex-col gap-2 max-w-md w-full px-4">
      {toasts.map((t) => {
        const bgColors: Record<ToastType, string> = {
          success: "bg-emerald-600 text-white dark:bg-emerald-700",
          error: "bg-rose-600 text-white dark:bg-rose-700",
          warning: "bg-amber-500 text-white dark:bg-amber-600",
          info: "bg-blue-600 text-white dark:bg-blue-700",
        };

        const icons: Record<ToastType, string> = {
          success: "✓",
          error: "✕",
          warning: "⚠️",
          info: "ℹ️",
        };

        return (
          <div
            key={t.id}
            className={`flex items-center justify-between gap-3 px-4 py-3 rounded-lg shadow-lg text-sm font-medium transition-all transform translate-y-0 ${bgColors[t.type]}`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-base font-bold shrink-0">{icons[t.type]}</span>
              <span className="min-w-0">{t.message}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {t.action && (
                <button
                  type="button"
                  onClick={() => {
                    t.action?.onClick();
                    onDismiss(t.id);
                  }}
                  className="text-xs font-semibold underline underline-offset-2 text-white/95 hover:text-white"
                >
                  {t.action.label}
                </button>
              )}
              <button
                onClick={() => onDismiss(t.id)}
                className="text-white/80 hover:text-white text-lg font-bold leading-none px-1"
                aria-label={translate("common.dismissToast", "Dismiss toast")}
              >
                ×
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
};
