"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { NavTabs } from "@/components/common/NavTabs";
import { useCan, useEnumLabels, useLocale, useRole, useToast } from "@/hooks";
import { whatsappCancelToast } from "@/features/clinic/whatsapp/labels";
import { ApiError } from "@/lib/api";
import {
  BookingCandidate,
  bookingRequestsApi,
  PendingBooking,
  RescheduleRequestRow,
} from "@/features/booking/api/bookingRequestsApi";
import { appointmentsApi } from "@/features/appointments/api/appointmentsApi";
import { APPOINTMENT_TYPES } from "@/features/appointments/constants/appointmentTypes";
import { BookingSettingsEditor } from "@/features/clinic/booking/components/BookingSettingsEditor";
import { CalenderIcon, ListIcon } from "@/icons";
import { dobToAge } from "@/features/patients/utils/birthDateUtils";
import { SelectMenu } from "@/components/form/SelectMenu";

const primaryBtn =
  "inline-flex h-10 items-center justify-center rounded-lg bg-brand-500 px-3 text-sm font-medium text-white transition-colors hover:bg-brand-600 disabled:opacity-50";
const quietBtn =
  "inline-flex h-10 items-center justify-center rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800";
const fieldClass =
  "h-10 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-white";

function BookingRequestsContent() {
  const { t, formatDateTime } = useLocale();
  const { getLabel } = useEnumLabels();
  const { toast } = useToast();
  const { isOwner } = useRole();
  const router = useRouter();
  const searchParams = useSearchParams();
  const canView = useCan("appointment:view");
  const canEdit = useCan("appointment:edit");
  const [pending, setPending] = useState<PendingBooking[]>([]);
  const [reschedules, setReschedules] = useState<RescheduleRequestRow[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [chooser, setChooser] = useState<{
    appointmentId: string;
    candidates: BookingCandidate[];
    appointmentType: string;
  } | null>(null);
  const [visitTypeById, setVisitTypeById] = useState<Record<string, string>>({});
  const requestedTab = searchParams.get("tab");
  const activeTab = requestedTab === "settings" && isOwner ? "settings" : "requests";

  const selectTab = (id: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (id === "settings") params.set("tab", "settings");
    else params.delete("tab");
    const query = params.toString();
    router.replace(query ? `/booking-requests?${query}` : "/booking-requests", { scroll: false });
  };

  const load = useCallback(async () => {
    if (!canView) return;
    try {
      const data = await bookingRequestsApi.list();
      setPending(Array.isArray(data.pending) ? data.pending : []);
      setReschedules(Array.isArray(data.reschedules) ? data.reschedules : []);
      setUnread(data.unread_notifications ?? 0);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("common.unexpectedError", "Something went wrong"));
    } finally {
      setLoading(false);
    }
  }, [canView, t]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      void load();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  const run = async (id: string, action: () => Promise<void>) => {
    setBusyId(id);
    try {
      await action();
      await load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("common.unexpectedError", "Something went wrong"));
    } finally {
      setBusyId(null);
    }
  };

  const when = (value: string | null | undefined) => (value ? formatDateTime(value) : "—");

  if (!canView) {
    return (
      <div className="p-6 text-sm text-gray-600 dark:text-gray-300">
        {t("bookingRequests.forbidden", "You cannot view booking requests.")}
      </div>
    );
  }

  const openCount = pending.length + reschedules.length;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 p-4 sm:p-6">
      <div>
        <h1 className="text-xl font-semibold text-gray-900 dark:text-white">
          {t("nav.bookingRequests", "Booking requests")}
        </h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          {t("bookingRequests.subtitle", "Pending online bookings and reschedule requests. This list refreshes every 15 seconds.")}
          {unread > 0 ? ` · ${unread} ${t("bookingRequests.unread", "unread")}` : ""}
        </p>
      </div>

      {isOwner ? (
        <NavTabs
          activeId={activeTab}
          onChange={selectTab}
          ariaLabel={t("nav.bookingRequests", "Booking requests")}
          tabs={[
            {
              id: "requests",
              label: (
                <span className="inline-flex items-center gap-2">
                  {t("bookingRequests.requestsTab", "Requests")}
                  {openCount > 0 ? (
                    <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-600 dark:bg-brand-500/15 dark:text-brand-400">
                      {openCount}
                    </span>
                  ) : null}
                </span>
              ),
              icon: <ListIcon className="h-7 w-7 fill-current" />,
            },
            {
              id: "settings",
              label: t("nav.bookingSettings", "Online booking"),
              icon: <CalenderIcon className="h-6 w-6 fill-current" />,
            },
          ]}
        />
      ) : null}

      {activeTab === "settings" ? (
        <BookingSettingsEditor />
      ) : (
        <>
          {error ? <p className="rounded-xl bg-error-50 px-3 py-2 text-sm text-error-600 dark:bg-error-500/10 dark:text-error-400">{error}</p> : null}
          {loading ? <p className="text-sm text-gray-500">{t("common.loading", "Loading...")}</p> : null}

          <section className="overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
            <header className="flex items-center justify-between border-b border-gray-100 px-4 py-3 dark:border-gray-800 sm:px-5">
              <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
                {t("bookingRequests.pending", "Pending confirmation")}
              </h2>
              <span className="text-xs text-gray-500">{pending.length}</span>
            </header>
            {pending.length === 0 && !loading ? (
              <p className="px-4 py-8 text-center text-sm text-gray-500 sm:px-5">
                {t("bookingRequests.nonePending", "No bookings are waiting.")}
              </p>
            ) : (
              <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                {pending.map((row) => (
                  <li key={row.id} className="space-y-3 px-4 py-4 sm:px-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-gray-900 dark:text-white">
                          {row.submitted_name || row.patient?.name || row.patient_id}
                        </p>
                        <p className="mt-1 text-sm text-gray-500">
                          {when(row.scheduled_at)}
                          {row.doctor?.name ? ` · ${row.doctor.name}` : ""}
                        </p>
                        {row.submitted_date_of_birth || row.submitted_address ? (
                          <p className="mt-0.5 text-sm text-gray-500">
                            {[
                              row.submitted_date_of_birth
                                ? t("bookingRequests.ageYears", "{years} years").replace(
                                    "{years}",
                                    String(dobToAge(row.submitted_date_of_birth).years)
                                  )
                                : null,
                              row.submitted_address,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        ) : null}
                        <p className="mt-0.5 text-xs text-gray-400">
                          {t("bookingRequests.expires", "Expires")} {when(row.pending_expires_at)}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <span className="inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">
                            {t("enums.appointmentStatus.pending_confirmation", "Pending confirmation")}
                          </span>
                          {row.phone_requests_today ? (
                            <span className="inline-flex rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                              {row.phone_requests_today} {t("bookingRequests.phoneToday", "requests from this phone today")}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                    {canEdit ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="text-xs text-gray-500">
                          <span className="sr-only">{t("bookingRequests.visitType", "Visit type")}</span>
                          <SelectMenu
                            aria-label={t("bookingRequests.visitType", "Visit type")}
                            className="h-10 w-auto text-sm"
                            value={visitTypeById[row.id] ?? ""}
                            onChange={(next) =>
                              setVisitTypeById((current) => ({ ...current, [row.id]: next }))
                            }
                            placeholder={t("bookingRequests.chooseVisitType", "Choose")}
                            options={APPOINTMENT_TYPES.map((type) => ({
                              value: type,
                              label: getLabel("appointmentType", type),
                            }))}
                          />
                        </label>
                        <button
                          type="button"
                          disabled={busyId === row.id || !visitTypeById[row.id]}
                          className={primaryBtn}
                          onClick={() =>
                            void run(row.id, async () => {
                              const appointmentType = visitTypeById[row.id];
                              if (!appointmentType) return;
                              const result = await bookingRequestsApi.confirm(row.id, { appointment_type: appointmentType });
                              if (result.kind === "chooser") {
                                setChooser({ appointmentId: row.id, candidates: result.candidates, appointmentType });
                                return;
                              }
                              setChooser(null);
                              toast.success(t("bookingRequests.confirmed", "Booking confirmed."));
                            })
                          }
                        >
                          {t("bookingRequests.confirm", "Confirm")}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === row.id}
                          className={quietBtn}
                          onClick={() =>
                            void run(row.id, async () => {
                              await bookingRequestsApi.cancel(row.id);
                              const detail = await appointmentsApi.getAppointment(row.id);
                              const message = detail.whatsapp?.find((item) => item.type === "cancellation" || item.type === "rejection");
                              toast.success(whatsappCancelToast(t, message?.status, message?.skip_reason));
                            })
                          }
                        >
                          {t("bookingRequests.cancel", "Cancel")}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === row.id}
                          className={quietBtn}
                          onClick={() =>
                            void run(row.id, async () => {
                              const issued = await bookingRequestsApi.manageLink(row.id);
                              await navigator.clipboard.writeText(
                                `${window.location.origin}${issued.manage_path}`
                              );
                              toast.success(t("bookingRequests.linkCopied", "New manage link copied. Older links no longer work."));
                            })
                          }
                        >
                          {t("bookingRequests.copyLink", "Reissue manage link")}
                        </button>
                      </div>
                    ) : null}
                    {chooser?.appointmentId === row.id ? (
                      <div className="rounded-xl bg-gray-50 p-3 dark:bg-gray-800/60">
                        <p className="text-sm text-gray-600 dark:text-gray-300">
                          {t("bookingRequests.choosePatient", "This phone matches more than one patient.")}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {chooser.candidates.map((candidate) => (
                            <button
                              key={candidate.id}
                              type="button"
                              className={quietBtn}
                              onClick={() =>
                                void run(row.id, async () => {
                                  await bookingRequestsApi.confirm(row.id, {
                                    patient_id: candidate.id,
                                    appointment_type: chooser.appointmentType,
                                  });
                                  setChooser(null);
                                  toast.success(t("bookingRequests.confirmed", "Booking confirmed."));
                                })
                              }
                            >
                              {candidate.name}
                            </button>
                          ))}
                          <button
                            type="button"
                            className={primaryBtn}
                            onClick={() =>
                              void run(row.id, async () => {
                                await bookingRequestsApi.confirm(row.id, {
                                  create_new: true,
                                  appointment_type: chooser.appointmentType,
                                });
                                setChooser(null);
                                toast.success(t("bookingRequests.confirmed", "Booking confirmed."));
                              })
                            }
                          >
                            {t("bookingRequests.createPatient", "Create a new patient")}
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
            <header className="flex items-center justify-between border-b border-gray-100 px-4 py-3 dark:border-gray-800 sm:px-5">
              <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
                {t("bookingRequests.reschedules", "Reschedule requests")}
              </h2>
              <span className="text-xs text-gray-500">{reschedules.length}</span>
            </header>
            {reschedules.length === 0 && !loading ? (
              <p className="px-4 py-8 text-center text-sm text-gray-500 sm:px-5">
                {t("bookingRequests.noneReschedule", "No open reschedule requests.")}
              </p>
            ) : (
              <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                {reschedules.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
                    <div>
                      <p className="font-medium text-gray-900 dark:text-white">{row.patient_name || row.appointment_id}</p>
                      <p className="mt-1 text-sm text-gray-500">
                        {when(row.current_start)} → {when(row.proposed_start)}
                      </p>
                    </div>
                    {canEdit ? (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busyId === row.id}
                          className={primaryBtn}
                          onClick={() =>
                            void run(row.id, async () => {
                              await bookingRequestsApi.approve(row.id);
                              toast.success(t("bookingRequests.approved", "Reschedule approved."));
                            })
                          }
                        >
                          {t("bookingRequests.approve", "Approve")}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === row.id}
                          className={quietBtn}
                          onClick={() =>
                            void run(row.id, async () => {
                              await bookingRequestsApi.reject(row.id);
                              toast.success(t("bookingRequests.rejected", "Reschedule rejected."));
                            })
                          }
                        >
                          {t("bookingRequests.reject", "Reject")}
                        </button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default function BookingRequestsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-gray-500">Loading...</div>}>
      <BookingRequestsContent />
    </Suspense>
  );
}
