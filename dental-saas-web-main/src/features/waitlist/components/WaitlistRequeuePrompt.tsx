"use client";

import React, { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Modal } from "@/components/ui/modal";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useCan, useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { queryKeys } from "@/lib/query/queryKeys";
import { useRemoveWaitlistEntry } from "../hooks/useWaitlistMutations";
import {
  closeWaitlistRequeuePrompt,
  startWaitlistRequeueEditing,
  useWaitlistRequeuePrompt,
} from "../store/requeuePrompt";
import { WaitlistEntryModal } from "./WaitlistEntryModal";

/**
 * After an appointment booked from the waitlist is cancelled or deleted, the
 * server puts its entry back to waiting. Reception confirms with the patient:
 * still needs an appointment (update the dates) or not (remove the entry).
 * Closing the prompt keeps the entry waiting.
 */
export function WaitlistRequeuePrompt() {
  const { entry, editing } = useWaitlistRequeuePrompt();
  const { t } = useLocale();
  const { toast } = useToast();
  const canManage = useCan("waitlist:manage");
  const queryClient = useQueryClient();
  const removeEntry = useRemoveWaitlistEntry();

  useEffect(() => {
    if (!entry) return;
    void queryClient.invalidateQueries({ queryKey: queryKeys.waitlist.lists() });
    // Without manage there is nothing to decide; release the matches prompt waiting behind this one.
    if (!canManage) closeWaitlistRequeuePrompt();
  }, [entry, canManage, queryClient]);

  if (!entry || !canManage) return null;

  // The prompt stays "open" while the dates are edited, so the matches prompt waits behind it.
  if (editing) {
    return <WaitlistEntryModal isOpen entry={entry} onClose={closeWaitlistRequeuePrompt} />;
  }

  const remove = async () => {
    try {
      await removeEntry.mutateAsync(entry.id);
      toast.success(t("waitlist.removeSuccess", "Removed from the waitlist"));
      closeWaitlistRequeuePrompt();
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : t("waitlist.removeError", "Could not remove this entry.")
      );
    }
  };

  return (
    <Modal isOpen onClose={closeWaitlistRequeuePrompt} className="max-w-md p-6">
      <h3 className="pe-10 text-lg font-semibold text-gray-800 dark:text-white">
        {t("waitlist.requeue.title", "Back on the waitlist")}
      </h3>
      <p className="mt-3 text-sm text-gray-600 dark:text-gray-300">
        {t(
          "waitlist.requeue.message",
          "This appointment was booked from the waitlist for {name}. Does the patient still need an appointment?"
        ).replace("{name}", entry.patient.full_name)}
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
        <button
          type="button"
          onClick={() => void remove()}
          disabled={removeEntry.isPending}
          className="inline-flex items-center gap-2 rounded-lg bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-200 disabled:opacity-60 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
        >
          {removeEntry.isPending && <ToothSpinner size={16} />}
          {t("waitlist.requeue.remove", "No, remove from waitlist")}
        </button>
        <button
          type="button"
          onClick={startWaitlistRequeueEditing}
          disabled={removeEntry.isPending}
          className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-600 disabled:opacity-60"
        >
          {t("waitlist.requeue.updateDates", "Yes, update dates")}
        </button>
      </div>
    </Modal>
  );
}
