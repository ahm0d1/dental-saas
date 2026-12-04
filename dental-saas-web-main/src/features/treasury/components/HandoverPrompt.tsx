"use client";

import React from "react";
import { clinicTimeLabel } from "@/features/waitlist/utils/clinicDateTime";
import { useLocale } from "@/hooks";
import { PendingHandover, TreasuryPerson } from "../types";

interface HandoverPromptProps {
  pending: PendingHandover | null;
  /** Only this person hands the drawer over next; anyone may while it is null. */
  holder: TreasuryPerson | null;
  /** False when today is already closed: a new hand-over would land on tomorrow. */
  canHandOver: boolean;
  currentUserId: string | null;
  timezone: string;
  onHandOver: () => void;
  onReceive: () => void;
}

export function HandoverPrompt({ pending, holder, canHandOver, currentUserId, timezone, onHandOver, onReceive }: HandoverPromptProps) {
  const { t, locale } = useLocale();

  if (!pending) {
    if (!canHandOver) return null;
    if (holder && holder.id !== currentUserId) {
      return (
        <p data-testid="handover-holder" className="text-sm text-gray-600 dark:text-gray-300">
          {t("treasury.drawerHeldBy", "The drawer is with {name}.").replace("{name}", holder.name)}
        </p>
      );
    }
    return (
      <button
        type="button"
        onClick={onHandOver}
        className="rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white"
      >
        {t("treasury.handOverDrawer", "Hand over the drawer")}
      </button>
    );
  }

  if (pending.handed_by.id === currentUserId) {
    return (
      <section
        data-testid="handover-waiting"
        className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm font-medium text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100"
      >
        {t("treasury.waitingHandover", "Waiting for the next person to receive the drawer.")}
      </section>
    );
  }

  const time = clinicTimeLabel(pending.handed_at, timezone, locale === "ar");

  return (
    <section
      data-testid="handover-receive"
      className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/40 dark:bg-amber-950/30"
    >
      <p className="text-sm font-medium text-amber-900 dark:text-amber-100">
        {t("treasury.receiveBanner", "{name} handed over the drawer at {time}. Count it and receive it.")
          .replace("{name}", pending.handed_by.name)
          .replace("{time}", time)}
      </p>
      <button
        type="button"
        onClick={onReceive}
        className="mt-3 rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white"
      >
        {t("treasury.receiveDrawer", "Receive the drawer")}
      </button>
    </section>
  );
}
