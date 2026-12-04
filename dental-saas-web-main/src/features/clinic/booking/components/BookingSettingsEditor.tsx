"use client";

import React, { useEffect, useState } from "react";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import { useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { bookingSettingsApi } from "../api/bookingSettingsApi";
import type { ClinicBookingSettings, ClinicBookingSettingsUpdate } from "../types";
import Checkbox from "@/components/form/input/Checkbox";

const EMPTY: ClinicBookingSettings = {
  slug: "",
  online_booking_enabled: false,
  whatsapp_enabled: false,
  public_name: "",
  contact_phone: "",
  timezone: "Africa/Cairo",
  min_notice_minutes: 60,
  max_horizon_days: 60,
  pending_expiry_working_minutes: 30,
  reschedule_hold_working_minutes: 30,
  temp_hold_minutes: 5,
  self_cancel_cutoff_hours: 12,
  max_active_upcoming_per_phone: 3,
  max_pending_per_phone: 2,
  max_bookings_per_phone_per_day: 1,
  online_slot_minutes: 30,
  allow_reschedule_any_doctor: false,
  visit_types: [
    { key: "consultation", duration_minutes: 30, enabled_online: false },
    { key: "follow_up", duration_minutes: 15, enabled_online: false },
  ],
  doctors: [],
};

function asDraft(settings: ClinicBookingSettings): ClinicBookingSettings {
  return {
    ...EMPTY,
    ...settings,
    slug: settings.slug ?? "",
    public_name: settings.public_name ?? "",
    contact_phone: settings.contact_phone ?? "",
    visit_types: EMPTY.visit_types.map((fallback) => {
      const saved = settings.visit_types?.find((type) => type.key === fallback.key);
      return saved ?? fallback;
    }),
    doctors: settings.doctors ?? [],
  };
}

function toPayload(draft: ClinicBookingSettings): ClinicBookingSettingsUpdate {
  return {
    slug: draft.slug?.trim() ? draft.slug.trim().toLowerCase() : null,
    online_booking_enabled: draft.online_booking_enabled,
    whatsapp_enabled: draft.whatsapp_enabled,
    public_name: draft.public_name?.trim() ? draft.public_name.trim() : null,
    contact_phone: draft.contact_phone?.trim() ? draft.contact_phone.trim() : null,
    timezone: draft.timezone.trim(),
    min_notice_minutes: Number(draft.min_notice_minutes),
    max_horizon_days: Number(draft.max_horizon_days),
    reschedule_hold_working_minutes: Number(draft.reschedule_hold_working_minutes),
    temp_hold_minutes: Number(draft.temp_hold_minutes),
    self_cancel_cutoff_hours: Number(draft.self_cancel_cutoff_hours),
    max_active_upcoming_per_phone: Number(draft.max_active_upcoming_per_phone),
    max_pending_per_phone: Number(draft.max_pending_per_phone),
    online_slot_minutes: Number(draft.online_slot_minutes),
    allow_reschedule_any_doctor: draft.allow_reschedule_any_doctor,
    visit_types: draft.visit_types.map((type) => ({
      key: type.key,
      duration_minutes: Number(type.duration_minutes),
      enabled_online: type.enabled_online,
    })),
    doctors: draft.doctors.map((doctor) => ({
      id: doctor.id,
      accepts_online_booking: doctor.accepts_online_booking,
    })),
  };
}

export const BookingSettingsEditor: React.FC = () => {
  const { t } = useLocale();
  const { toast } = useToast();
  const [draft, setDraft] = useState<ClinicBookingSettings>(EMPTY);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    let cancelled = false;
    bookingSettingsApi
      .get()
      .then((settings) => {
        if (!cancelled) {
          setDraft(asDraft(settings));
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setGeneralError(
            err instanceof ApiError
              ? err.message
              : t("bookingSettings.loadError", "Could not load booking settings.")
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  const inputClass =
    "h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 focus:border-brand-500 focus:outline-hidden dark:border-gray-800 dark:bg-gray-900 dark:text-white";

  const setField = <K extends keyof ClinicBookingSettings>(key: K, value: ClinicBookingSettings[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setGeneralError(null);
    setFieldErrors({});
    setIsSaving(true);
    try {
      const saved = await bookingSettingsApi.update(toPayload(draft));
      setDraft(asDraft(saved));
      toast.success(t("bookingSettings.saveSuccess", "Booking settings saved."));
    } catch (err) {
      if (err instanceof ApiError) {
        setGeneralError(err.getDisplayMessage(t("bookingSettings.saveError", "Could not save booking settings.")));
        if (err.errors) {
          setFieldErrors(err.errors);
        }
      } else {
        setGeneralError(t("bookingSettings.saveError", "Could not save booking settings."));
      }
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-14 animate-pulse rounded-lg bg-gray-100 dark:bg-gray-800" />
        ))}
      </div>
    );
  }

  const portalSlug = (draft.slug ?? "").trim().toLowerCase();
  const portalUrl = origin && portalSlug ? `${origin}/book/${portalSlug}` : "";

  const copyPortalUrl = async () => {
    if (!portalUrl) return;
    await navigator.clipboard.writeText(portalUrl);
    toast.success(t("bookingSettings.urlCopied", "Booking link copied."));
  };

  const sectionClass = "space-y-4 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-gray-900 sm:p-5";
  const switchClass =
    "flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-gray-200 px-3 py-3 text-sm font-medium text-gray-800 transition-colors hover:border-gray-300 dark:border-gray-800 dark:text-gray-100 dark:hover:border-gray-700";

  return (
    <form onSubmit={handleSave} className="space-y-4">
      <p className="text-sm text-gray-500 dark:text-gray-400">
        {t(
          "bookingSettings.subtitle",
          "Online booking and WhatsApp stay off until you turn them on. The staff calendar is unchanged."
        )}
      </p>
      {generalError && <FormErrorAlert message={generalError} errors={fieldErrors} />}

      <section className={sectionClass}>
        <h2 className="text-sm font-semibold text-gray-900 dark:text-white">{t("bookingSettings.flags", "Features")}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={switchClass}>
            {t("bookingSettings.onlineBooking", "Online booking")}
            <Checkbox
              checked={draft.online_booking_enabled}
              onChange={(checked) => setField("online_booking_enabled", checked)}
            />
          </label>
          <label className={switchClass}>
            {t("bookingSettings.whatsapp", "WhatsApp")}
            <Checkbox
              checked={draft.whatsapp_enabled}
              onChange={(checked) => setField("whatsapp_enabled", checked)}
            />
          </label>
        </div>
      </section>

      <section className={sectionClass}>
        <h2 className="text-sm font-semibold text-gray-900 dark:text-white">{t("bookingSettings.portalSection", "Public page")}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm text-gray-700 dark:text-gray-300">
            {t("bookingSettings.slug", "Booking address")}
            <input
              className={`${inputClass} mt-1`}
              value={draft.slug ?? ""}
              onChange={(event) => setField("slug", event.target.value)}
              placeholder="smile-clinic"
            />
          </label>
          <label className="block text-sm text-gray-700 dark:text-gray-300">
            {t("bookingSettings.publicName", "Public name")}
            <input
              className={`${inputClass} mt-1`}
              value={draft.public_name ?? ""}
              onChange={(event) => setField("public_name", event.target.value)}
            />
          </label>
          <label className="block text-sm text-gray-700 dark:text-gray-300">
            {t("bookingSettings.contactPhone", "Contact phone")}
            <input
              className={`${inputClass} mt-1`}
              value={draft.contact_phone ?? ""}
              onChange={(event) => setField("contact_phone", event.target.value)}
            />
          </label>
          <label className="block text-sm text-gray-700 dark:text-gray-300">
            {t("bookingSettings.timezone", "Portal timezone")}
            <input
              className={`${inputClass} mt-1`}
              value={draft.timezone}
              onChange={(event) => setField("timezone", event.target.value)}
            />
          </label>
        </div>
        <label className="block text-sm text-gray-700 dark:text-gray-300">
          {t("bookingSettings.portalUrl", "Booking portal link")}
          <div className="mt-1 flex gap-2">
            <input
              readOnly
              className={`${inputClass} font-mono`}
              value={portalUrl}
              placeholder={t("bookingSettings.portalUrlEmpty", "Add a booking address to get the link")}
              dir="ltr"
              onFocus={(event) => event.currentTarget.select()}
            />
            <button
              type="button"
              disabled={!portalUrl}
              onClick={() => void copyPortalUrl()}
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg border border-gray-200 px-3 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-50 dark:border-gray-800 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              {t("bookingSettings.copyUrl", "Copy")}
            </button>
          </div>
        </label>
      </section>

      <section className={sectionClass}>
        <h2 className="text-sm font-semibold text-gray-900 dark:text-white">{t("bookingSettings.limitsSection", "How many bookings")}</h2>
        <label className="block max-w-sm text-sm text-gray-700 dark:text-gray-300">
          {t("bookingSettings.slotMinutes", "Online slot length (minutes)")}
          <input
            type="number"
            min={5}
            max={240}
            className={`${inputClass} mt-1`}
            value={draft.online_slot_minutes}
            onChange={(event) => setField("online_slot_minutes", Number(event.target.value))}
          />
          <span className="mt-1 block text-xs text-gray-500">
            {t(
              "bookingSettings.slotMinutesHelp",
              "Length of each online booking. Patients choose a doctor and time. Reception chooses the visit type when confirming."
            )}
          </span>
        </label>
      </section>

      <details className={sectionClass}>
        <summary className="cursor-pointer text-sm font-semibold text-gray-900 dark:text-white">
          {t("bookingSettings.moreRules", "More rules")}
        </summary>
        <div className="grid gap-4 pt-4 sm:grid-cols-2 lg:grid-cols-3">
          {(
            [
              ["min_notice_minutes", "bookingSettings.minNotice", "Minimum notice (minutes)"],
              ["max_horizon_days", "bookingSettings.horizon", "How far ahead (days)"],
              ["reschedule_hold_working_minutes", "bookingSettings.rescheduleHold", "Reschedule hold (working minutes)"],
              ["temp_hold_minutes", "bookingSettings.tempHold", "Checkout hold (minutes)"],
              ["self_cancel_cutoff_hours", "bookingSettings.cancelCutoff", "Self-cancel cutoff (hours)"],
              ["max_active_upcoming_per_phone", "bookingSettings.maxActive", "Active bookings per phone"],
              ["max_pending_per_phone", "bookingSettings.maxPending", "Pending bookings per phone"],
            ] as const
          ).map(([key, labelKey, fallback]) => (
            <label key={key} className="block text-sm text-gray-700 dark:text-gray-300">
              {t(labelKey, fallback)}
              <input
                type="number"
                className={`${inputClass} mt-1`}
                value={draft[key]}
                onChange={(event) => setField(key, Number(event.target.value))}
              />
            </label>
          ))}
        </div>
        <label className={`${switchClass} mt-4`}>
          {t("bookingSettings.anyDoctor", "Allow reschedule with any online doctor")}
          <Checkbox
            checked={draft.allow_reschedule_any_doctor}
            onChange={(checked) => setField("allow_reschedule_any_doctor", checked)}
          />
        </label>
      </details>

      <section className={sectionClass}>
        <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
          {t("bookingSettings.doctors", "Doctors who accept online booking")}
        </h2>
        {draft.doctors.length === 0 ? (
          <p className="text-sm text-gray-500">{t("bookingSettings.noDoctors", "No active doctors.")}</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {draft.doctors.map((doctor) => (
              <label key={doctor.id} className={switchClass}>
                {doctor.name}
                <Checkbox
                  checked={doctor.accepts_online_booking}
                  onChange={(accepts) => {
                    setDraft((prev) => ({
                      ...prev,
                      doctors: prev.doctors.map((row) =>
                        row.id === doctor.id ? { ...row, accepts_online_booking: accepts } : row
                      ),
                    }));
                  }}
                />
              </label>
            ))}
          </div>
        )}
      </section>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={isSaving}
          className="inline-flex h-10 items-center justify-center rounded-lg bg-brand-500 px-4 text-sm font-medium text-white transition-colors hover:bg-brand-600 disabled:opacity-60"
        >
          {isSaving ? t("common.saving", "Saving...") : t("common.save", "Save")}
        </button>
      </div>
    </form>
  );
};
