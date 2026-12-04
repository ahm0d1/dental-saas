"use client";

import React, { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Modal } from "@/components/ui/modal";
import ToothSpinner from "@/components/common/ToothSpinner";
import { useClinicHours } from "@/features/clinic/hours/useClinicHours";
import { formatCalendarDate } from "@/features/lab-works/utils/labWorkDates";
import { treatmentTemplatesApi } from "@/features/treatments/api/treatmentsApi";
import { pickLocalizedTreatmentName } from "@/features/treatments/utils/localizedTreatmentName";
import { useCan, useLocale, useToast } from "@/hooks";
import { ApiError, apiEvents } from "@/lib/api";
import { formatTimeAmPm } from "@/lib/dateUtils";
import { queryKeys } from "@/lib/query/queryKeys";
import { toWholeUnitAmount } from "@/lib/wholeUnitMoneyInput";
import { waitlistApi } from "../api/waitlistApi";
import { closeWaitlistMatches, useFreedWaitlistSlot } from "../store/freedSlotPrompt";
import { useWaitlistRequeuePrompt } from "../store/requeuePrompt";
import { WaitlistEntry } from "../types";
import { clinicDateTimeToIso } from "../utils/clinicDateTime";
import { waitlistBookingStart, waitlistDatesLabel, waitlistTimeLabel } from "../utils/waitlistDisplay";

/**
 * After an appointment frees its slot, lists the patients waiting for it so
 * reception can call and book one right away. Rendered once in the admin
 * layout: it shows on any screen and stays until a booking or Close. It
 * waits while the "still needs an appointment?" prompt is open.
 */
export function WaitlistMatchesPrompt() {
  const slot = useFreedWaitlistSlot();
  const requeue = useWaitlistRequeuePrompt();
  const { t, locale, formatDateTime } = useLocale();
  const isArabic = locale === "ar";
  const { toast } = useToast();
  const { timezone } = useClinicHours();
  const queryClient = useQueryClient();
  const canView = useCan("waitlist:view");
  const canManage = useCan("waitlist:manage");
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [bookingId, setBookingId] = useState<string | null>(null);

  const matchesQuery = useQuery({
    queryKey: [...queryKeys.waitlist.all, "matches", slot] as const,
    queryFn: () =>
      waitlistApi.matches({
        doctor_id: slot!.doctorId,
        date: slot!.date,
        time: slot!.time,
        duration_minutes: slot!.durationMinutes,
        exclude_patient_id: slot!.patientId,
      }),
    enabled: Boolean(slot) && canView,
    staleTime: 0,
    gcTime: 0,
  });

  const matches = matchesQuery.data ?? [];

  useEffect(() => {
    setConfirmingId(null);
  }, [slot]);

  // Nothing to offer: forget the slot quietly.
  useEffect(() => {
    if (!slot) return;
    if (!canView || matchesQuery.isError || (matchesQuery.isSuccess && matches.length === 0)) {
      closeWaitlistMatches();
    }
  }, [slot, canView, matchesQuery.isError, matchesQuery.isSuccess, matches.length]);

  if (!slot || !canView || matches.length === 0) return null;
  if (requeue.entry) return null;

  const book = async (entry: WaitlistEntry) => {
    const start = waitlistBookingStart(slot.time, entry);
    setBookingId(entry.id);
    try {
      const serviceId = entry.treatment?.id ?? null;
      const fee = serviceId
        ? toWholeUnitAmount((await treatmentTemplatesApi.getTemplate(serviceId)).default_price)
        : null;

      await waitlistApi.book(entry.id, {
        doctor_id: slot.doctorId,
        scheduled_at: clinicDateTimeToIso(slot.date, start, timezone),
        duration_minutes: entry.duration_minutes,
        ...(serviceId ? { service_id: serviceId, fee } : {}),
      });

      toast.success(t("waitlist.matches.bookSuccess", "Booked from the waitlist"));
      closeWaitlistMatches();
      void queryClient.invalidateQueries({ queryKey: queryKeys.waitlist.lists() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.appointments.all });
      apiEvents.triggerAppointmentsRefresh();
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : t("waitlist.matches.bookError", "Could not book this waitlist entry.")
      );
    } finally {
      setBookingId(null);
      setConfirmingId(null);
    }
  };

  const slotLine = t("waitlist.matches.slot", "{date} at {time} · {minutes} min")
    .replace("{date}", formatCalendarDate(slot.date, locale))
    .replace("{time}", formatTimeAmPm(slot.time, isArabic))
    .replace("{minutes}", String(slot.durationMinutes));

  return (
    <Modal isOpen onClose={closeWaitlistMatches} className="max-w-lg overflow-hidden p-0">
      <div className="flex h-full min-h-0 flex-1 flex-col">
        <div className="shrink-0 border-b border-gray-100 px-6 pb-4 pt-6 dark:border-gray-800">
          <h3 className="pe-10 text-lg font-semibold text-gray-800 dark:text-white">
            {t("waitlist.matches.promptTitle", "A slot just opened")}
          </h3>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
            <span dir="ltr">{slotLine}</span>
            {slot.doctorName ? ` · ${slot.doctorName}` : ""}
          </p>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {t("waitlist.matches.count", "{count} waiting patients fit this slot. Call one and book.").replace(
              "{count}",
              String(matches.length)
            )}
          </p>
        </div>

        <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto px-6 py-4 custom-scrollbar">
          {matches.map((entry) => {
            const start = waitlistBookingStart(slot.time, entry);
            const confirming = confirmingId === entry.id;
            const busy = bookingId === entry.id;
            return (
              <li
                key={entry.id}
                className="rounded-xl border border-gray-100 px-3 py-3 dark:border-gray-800"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-gray-800 dark:text-white">
                      {entry.patient.full_name}
                    </p>
                    {entry.patient.phone && (
                      <a
                        href={`tel:${entry.patient.phone}`}
                        dir="ltr"
                        className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400"
                      >
                        {entry.patient.phone}
                      </a>
                    )}
                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                      {waitlistDatesLabel(entry, locale, t)} ·{" "}
                      <span dir={entry.time_from ? "ltr" : undefined}>{waitlistTimeLabel(entry, locale, t)}</span>
                      {entry.treatment ? ` · ${pickLocalizedTreatmentName(entry.treatment, locale)}` : ""}
                    </p>
                    <p className="text-xs text-gray-400">
                      {t("waitlist.matches.waitingSince", "Waiting since {date}").replace(
                        "{date}",
                        formatDateTime(entry.created_at)
                      )}
                    </p>
                  </div>

                  {canManage && !confirming && (
                    <button
                      type="button"
                      onClick={() => setConfirmingId(entry.id)}
                      disabled={bookingId !== null}
                      className="shrink-0 rounded-lg bg-brand-500 px-3 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60"
                    >
                      {t("waitlist.matches.bookAt", "Book at {time}").replace("{time}", formatTimeAmPm(start, isArabic))}
                    </button>
                  )}
                </div>

                {confirming && (
                  <div className="mt-3 flex flex-wrap items-center justify-end gap-2 rounded-lg bg-brand-50 px-3 py-2 dark:bg-brand-500/10">
                    <span className="me-auto text-sm text-gray-700 dark:text-gray-200">
                      {t("waitlist.matches.bookConfirm", "Book {name} on {date} at {time}?")
                        .replace("{name}", entry.patient.full_name)
                        .replace("{date}", formatCalendarDate(slot.date, locale))
                        .replace("{time}", formatTimeAmPm(start, isArabic))}
                    </span>
                    <button
                      type="button"
                      onClick={() => setConfirmingId(null)}
                      disabled={busy}
                      className="rounded-lg bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-60 dark:bg-gray-800 dark:text-gray-200"
                    >
                      {t("common.cancel", "Cancel")}
                    </button>
                    <button
                      type="button"
                      onClick={() => void book(entry)}
                      disabled={busy}
                      className="inline-flex items-center gap-2 rounded-lg bg-brand-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60"
                    >
                      {busy && <ToothSpinner size={14} />}
                      {t("waitlist.matches.confirmBook", "Confirm booking")}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        <div className="flex shrink-0 justify-end border-t border-gray-100 px-6 py-4 dark:border-gray-800">
          <button
            type="button"
            onClick={closeWaitlistMatches}
            disabled={bookingId !== null}
            className="rounded-lg bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-200 disabled:opacity-60 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
          >
            {t("waitlist.matches.close", "Not now")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
