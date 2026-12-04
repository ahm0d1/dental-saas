"use client";

import React, { useCallback, useRef, useState } from "react";
import { ConfirmDialog } from "./ConfirmDialog";

export type ConfirmOptions = {
  title: string;
  message?: string;
  confirmLabel: string;
  tone?: "danger" | "primary";
};

export type PromptOptions = ConfirmOptions & { inputLabel: string };

type Request = ConfirmOptions & { inputLabel?: string; resolve: (value: string | null) => void };

/**
 * The app's own dialog in place of window.confirm / window.prompt.
 * Render `dialog` once in the component, then:
 *   if (!(await confirm({ title, confirmLabel }))) return;
 *   const reason = await prompt({ title, inputLabel, confirmLabel }); // null when cancelled
 */
export function useConfirm() {
  const [request, setRequest] = useState<Request | null>(null);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const pending = useRef<Request | null>(null);

  const ask = useCallback(
    (options: ConfirmOptions, inputLabel?: string) =>
      new Promise<string | null>((resolve) => {
        pending.current?.resolve(null);
        const next = { ...options, inputLabel, resolve };
        pending.current = next;
        setRequest(next);
        setText("");
        setOpen(true);
      }),
    []
  );

  const confirm = useCallback(
    (options: ConfirmOptions) => ask(options).then((value) => value !== null),
    [ask]
  );
  const prompt = useCallback((options: PromptOptions) => ask(options, options.inputLabel), [ask]);

  const settle = (value: string | null) => {
    pending.current?.resolve(value);
    pending.current = null;
    setOpen(false);
  };

  const needsText = Boolean(request?.inputLabel);
  const trimmed = text.trim();

  const dialog = (
    <ConfirmDialog
      open={open}
      title={request?.title ?? ""}
      warning={request?.message}
      confirmLabel={request?.confirmLabel ?? ""}
      tone={request?.tone}
      confirmDisabled={needsText && !trimmed}
      onConfirm={() => settle(needsText ? trimmed : "")}
      onClose={() => settle(null)}
    >
      {needsText ? (
        <label className="mt-4 block text-sm font-medium text-gray-700 dark:text-gray-300">
          {request?.inputLabel}
          <textarea
            autoFocus
            rows={3}
            value={text}
            onChange={(event) => setText(event.target.value)}
            className="mt-1.5 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 focus:border-brand-500 focus:outline-hidden dark:border-gray-700 dark:bg-gray-900 dark:text-white"
          />
        </label>
      ) : null}
    </ConfirmDialog>
  );

  return { confirm, prompt, dialog };
}
