"use client";

import React, { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Script from "next/script";
import flatpickr from "flatpickr";
import { Arabic } from "flatpickr/dist/l10n/ar";
import "flatpickr/dist/flatpickr.css";
import { FormField } from "@/components/common/FormField";
import { CLINIC_WEEK_START_JS_DAY } from "@/lib/dateUtils";
import { portalAcceptLanguage, portalCopy, PortalLocale, setPortalAcceptLanguage } from "./portalCopy";
import type { PublicSlot } from "./PublicSlotCalendar";
import Checkbox from "@/components/form/input/Checkbox";
import { SelectMenu } from "@/components/form/SelectMenu";

type Clinic = {
  name: string;
  phone: string | null;
  timezone: string;
  slot_minutes: number;
  max_horizon_days?: number;
  doctors: { public_id: string; name: string }[];
  turnstile_site_key: string | null;
};

type Slot = PublicSlot;

type HoldSummary = {
  duration_minutes: number;
  doctor_public_id: string;
  doctor_name: string;
  start_at: string;
  timezone: string;
};

type BookingResult = {
  manage_token: string;
  pending_expires_at: string | null;
  grace_cancel_until: string | null;
  summary: { name: string; start_at: string; timezone: string; phone: string | null; status?: string };
};

const fieldClass =
  "w-full h-11 px-3 py-2 text-sm rounded-[10px] border border-gray-200 bg-gray-50 text-gray-800 dark:border-gray-800 dark:bg-gray-900 dark:text-white focus:border-brand-500 focus:bg-white dark:focus:bg-gray-900 focus:outline-hidden";

const CARD_CLASS =
  "rounded-2xl border border-gray-200 bg-white p-5 shadow-theme-xs dark:border-gray-800 dark:bg-gray-900";
const CARD_TITLE_CLASS = "text-base font-semibold text-gray-800 dark:text-white";
const FORM_ID = "portal-booking-form";

function timeLabel(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

function clinicSlotFields(iso: string, timeZone: string): { date: string; time: string } {
  const date = new Date(iso);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value])
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(date),
  };
}

const PORTAL_NAME_MAX = 80;
const PORTAL_NAME_MIN = 2;
const PORTAL_PHONE_DIGITS = 11;

function sanitizePortalPhone(value: string): string {
  return value.replace(/\D/g, "").slice(0, PORTAL_PHONE_DIGITS);
}

function validPortalPhone(value: string): boolean {
  return /^01[0125]\d{8}$/.test(value);
}

function validPortalName(value: string): boolean {
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (trimmed.length < PORTAL_NAME_MIN || trimmed.length > PORTAL_NAME_MAX) return false;
  return /^[\p{L}\p{M} '\-]+$/u.test(trimmed);
}

function apiError(
  status: number,
  body: { message?: string; errors?: Record<string, string[]> },
  fallback: string,
  rateLimitLabel: string
): string {
  if (status === 429 || body.message === "Too Many Attempts.") {
    return rateLimitLabel;
  }
  const first = body.errors ? Object.values(body.errors).flat()[0] : undefined;
  return first || body.message || fallback;
}

function GraceCountdown({ until }: { until: string }) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const left = Math.max(0, new Date(until).getTime() - now);
  const minutes = Math.floor(left / 60000);
  const seconds = Math.floor((left % 60000) / 1000);
  return <span dir="ltr">{String(minutes).padStart(2, "0")}:{String(seconds).padStart(2, "0")}</span>;
}

function graceOpen(until: string | null, now: number): boolean {
  if (!until) return false;
  return new Date(until).getTime() > now;
}

function HoldCountdown({ expiresAt, expiredLabel }: { expiresAt: string; expiredLabel: string }) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const left = Math.max(0, new Date(expiresAt).getTime() - now);
  if (left === 0) return <span>{expiredLabel}</span>;
  const minutes = Math.floor(left / 60000);
  const seconds = Math.floor((left % 60000) / 1000);
  return <span>{minutes}:{String(seconds).padStart(2, "0")}</span>;
}

declare global {
  interface Window {
    turnstile?: { getResponse: () => string | undefined; reset: () => void };
  }
}

// Turnstile tokens are single-use, so every hold needs a fresh one. After a reset the
// widget issues the next token in the background; wait a few seconds for it.
async function turnstileToken(required: boolean): Promise<string> {
  for (let waited = 0; required && waited < 5000; waited += 250) {
    const token = window.turnstile?.getResponse();
    if (token) return token;
    await new Promise((resolve) => window.setTimeout(resolve, 250));
  }
  return window.turnstile?.getResponse() ?? "";
}

function localDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function locale(): PortalLocale {
  if (typeof window === "undefined") return "ar";
  return window.sessionStorage.getItem("portal_locale") === "en" ? "en" : "ar";
}

async function publicJson<T>(path: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  const response = await fetch(path, {
    ...init,
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Accept-Language": portalAcceptLanguage(),
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const body = (await response.json().catch(() => ({}))) as T;
  return { status: response.status, body };
}

export function PublicBook() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const [lang, setLang] = useState<PortalLocale>("ar");
  const copy = portalCopy[lang];
  const [clinic, setClinic] = useState<Clinic | null>(null);
  const [missing, setMissing] = useState(false);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [hold, setHold] = useState<{ token: string; expires_at: string; summary: HoldSummary } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [age, setAge] = useState("");
  const [address, setAddress] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BookingResult | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [cancelClosed, setCancelClosed] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const holdRef = useRef(hold);
  const heldAtRef = useRef(0);
  const draftRef = useRef({ name, phone, age, address, consent, website, lang });
  holdRef.current = hold;
  draftRef.current = { name, phone, age, address, consent, website, lang };
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const currentDateRef = useRef(currentDate);
  currentDateRef.current = currentDate;
  const [draftDoctor, setDraftDoctor] = useState("");
  const calendarInputRef = useRef<HTMLInputElement>(null);
  const calendarHostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPortalAcceptLanguage(lang);
  }, [lang]);

  useEffect(() => {
    const saved = locale();
    setLang(saved);
    document.documentElement.lang = saved;
    document.documentElement.dir = saved === "ar" ? "rtl" : "ltr";
  }, [params.slug]);

  useEffect(() => {
    let cancelled = false;
    publicJson<{ data?: Clinic; redirect_slug?: string; message?: string }>(`/api/public/clinics/${params.slug}`).then(
      ({ status, body }) => {
        if (cancelled) return;
        if (body.redirect_slug) {
          router.replace(`/book/${body.redirect_slug}`);
          return;
        }
        if (status !== 200 || !body.data) {
          setMissing(true);
          return;
        }
        const data = body.data;
        setClinic(data);
        setDraftDoctor((current) => current || data.doctors[0]?.public_id || "");
      }
    );
    return () => {
      cancelled = true;
    };
  }, [params.slug, router]);

  useEffect(() => {
    if (!clinic) return;
    const day = localDate(currentDate);
    const query = new URLSearchParams({
      from: day,
      to: day,
    });
    let cancelled = false;
    setSlotsLoading(true);
    publicJson<{ data?: { slots: Slot[] } }>(`/api/public/clinics/${params.slug}/availability?${query}`).then(({ body }) => {
      if (cancelled) return;
      setSlots(body.data?.slots ?? []);
      setSlotsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [clinic, params.slug, currentDate]);

  // Inline month calendar (same flatpickr setup as the staff booking page).
  useEffect(() => {
    if (!clinic || !calendarInputRef.current || !calendarHostRef.current) return;
    const maxDate = new Date();
    maxDate.setDate(maxDate.getDate() + (clinic.max_horizon_days ?? 60));
    const instance = flatpickr(calendarInputRef.current, {
      inline: true,
      appendTo: calendarHostRef.current,
      dateFormat: "Y-m-d",
      defaultDate: currentDateRef.current,
      minDate: "today",
      maxDate,
      disableMobile: true,
      locale:
        lang === "ar"
          ? { ...Arabic, firstDayOfWeek: CLINIC_WEEK_START_JS_DAY }
          : { firstDayOfWeek: CLINIC_WEEK_START_JS_DAY },
      onChange: (dates) => {
        if (!dates[0]) return;
        setError(null);
        setCurrentDate(dates[0]);
      },
    });
    return () => instance.destroy();
  }, [clinic, lang]);

  const reloadAvailability = async () => {
    const day = localDate(currentDate);
    const query = new URLSearchParams({
      from: day,
      to: day,
    });
    const refreshed = await publicJson<{ data?: { slots: Slot[] } }>(
      `/api/public/clinics/${params.slug}/availability?${query}`
    );
    setSlots(refreshed.body.data?.slots ?? []);
  };

  const choose = async (slot: Slot) => {
    setBusy(true);
    setError(null);
    setSelectedId(`${slot.doctor_public_id}|${slot.start_at}`);
    const turnstile_token = await turnstileToken(Boolean(clinic?.turnstile_site_key));
    const { status, body } = await publicJson<{
      data?: { token: string; expires_at: string; summary: HoldSummary };
      message?: string;
      errors?: Record<string, string[]>;
    }>(`/api/public/clinics/${params.slug}/holds`, {
      method: "POST",
      body: JSON.stringify({
        doctor_public_id: slot.doctor_public_id,
        start_at: slot.start_at,
        turnstile_token,
      }),
    });
    // The token is used up by this request (even when it fails); get a new one for the next time choice.
    window.turnstile?.reset();
    setBusy(false);
    if (status !== 200 || !body.data?.summary) {
      setSelectedId(null);
      setError(apiError(status, body, copy.slotTaken, copy.tooManyAttempts));
      await reloadAvailability();
      return;
    }
    heldAtRef.current = Date.now();
    setHold({ token: body.data.token, expires_at: body.data.expires_at, summary: body.data.summary });
    setDraftDoctor(body.data.summary.doctor_public_id);
    setSelectedId(`${body.data.summary.doctor_public_id}|${body.data.summary.start_at}`);
  };

  const submit = async () => {
    const current = holdRef.current;
    if (!current) return;
    const draft = draftRef.current;
    if (!validPortalName(draft.name)) {
      setError(copy.nameInvalid);
      return;
    }
    if (!validPortalPhone(draft.phone)) {
      setError(copy.phoneInvalid);
      return;
    }
    const ageYears = Number(draft.age);
    if (draft.age.trim() === "" || !Number.isInteger(ageYears) || ageYears < 0 || ageYears > 120) {
      setError(copy.ageInvalid);
      return;
    }
    const cleanAddress = draft.address.trim().replace(/\s+/g, " ");
    if (cleanAddress.length < 3) {
      setError(copy.addressInvalid);
      return;
    }
    setBusy(true);
    setError(null);
    const remaining = 3200 - (Date.now() - heldAtRef.current);
    if (remaining > 0) {
      await new Promise((resolve) => window.setTimeout(resolve, remaining));
    }
    if (holdRef.current?.token !== current.token) {
      setBusy(false);
      return;
    }
    const { status, body } = await publicJson<{ data?: BookingResult; message?: string; errors?: Record<string, string[]> }>(
      `/api/public/clinics/${params.slug}/bookings`,
      {
        method: "POST",
        body: JSON.stringify({
          hold_token: current.token,
          patient_name: draft.name,
          phone: draft.phone,
          address: cleanAddress,
          age_years: ageYears,
          consent: draft.consent,
          locale: draft.lang,
          website: draft.website,
          turnstile_token: window.turnstile?.getResponse() ?? "",
        }),
      }
    );
    setBusy(false);
    if (status !== 200 || !body.data) {
      setError(apiError(status, body, copy.slotTaken, copy.tooManyAttempts));
      await reloadAvailability();
      return;
    }
    setResult(body.data);
    setCancelled(false);
    setCancelClosed(false);
    setHold(null);
    setSelectedId(null);
    await reloadAvailability();
  };

  const cancelBooking = async () => {
    if (!result?.manage_token || !graceOpen(result.grace_cancel_until, Date.now())) {
      setCancelClosed(true);
      return;
    }
    setBusy(true);
    setError(null);
    const { status, body } = await publicJson<{ data?: { status: string }; message?: string; errors?: Record<string, string[]> }>(
      `/api/public/manage/${result.manage_token}/cancel`,
      { method: "POST" }
    );
    setBusy(false);
    if (status === 200 && body.data?.status === "cancelled") {
      setCancelled(true);
      await reloadAvailability();
      return;
    }
    setCancelClosed(true);
    setError(apiError(status, body, copy.cancelClosed, copy.tooManyAttempts));
  };

  const closeWizard = async () => {
    if (hold) {
      await publicJson(`/api/public/clinics/${params.slug}/holds/${hold.token}`, { method: "DELETE" });
    }
    setHold(null);
    setResult(null);
    setCancelled(false);
    setCancelClosed(false);
    setError(null);
  };

  useEffect(() => {
    if (!result?.grace_cancel_until || cancelled) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [result?.grace_cancel_until, cancelled]);

  if (missing) {
    return <main className="mx-auto max-w-lg p-6 text-center">{copy.unavailable}</main>;
  }
  if (!clinic) {
    return <main className="mx-auto max-w-lg p-6">{copy.loading}</main>;
  }
  const wizardOpen = result !== null;
  const canGraceCancel = result !== null && !cancelled && !cancelClosed && graceOpen(result.grace_cancel_until, now);
  const day = localDate(currentDate);
  const slotFields = hold ? clinicSlotFields(hold.summary.start_at, hold.summary.timezone) : null;
  const selectionMatches = hold !== null && draftDoctor === hold.summary.doctor_public_id && day === slotFields?.date;
  const openForDoctor = slots.filter((slot) => slot.doctor_public_id === draftDoctor);
  const doctorTimes = (
    hold && selectionMatches && !openForDoctor.some((slot) => slot.start_at === hold.summary.start_at)
      ? [{ doctor_public_id: hold.summary.doctor_public_id, doctor_name: hold.summary.doctor_name, start_at: hold.summary.start_at }, ...openForDoctor]
      : openForDoctor
  ).sort((a, b) => a.start_at.localeCompare(b.start_at));
  const canSubmit = !busy && consent && !slotsLoading && selectionMatches;
  const selectedDateLabel = new Intl.DateTimeFormat(lang === "ar" ? "ar-EG-u-nu-latn" : "en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(currentDate);
  const slotLabel = (iso: string) => {
    const label = timeLabel(iso, clinic.timezone);
    return lang === "ar" ? label.replace("AM", "ص").replace("PM", "م") : label;
  };

  const submitButton = (extraClass: string) => (
    <button
      type="submit"
      form={FORM_ID}
      disabled={!canSubmit}
      className={`items-center justify-center gap-2 h-11 px-6 text-sm font-medium text-white bg-brand-500 rounded-full hover:bg-brand-600 disabled:opacity-50 shadow-theme-xs transition-colors ${extraClass}`}
    >
      {copy.submit}
    </button>
  );

  return (
    <main className="mx-auto w-full max-w-[1400px] min-w-0 space-y-5 p-3 pb-28 sm:p-6 sm:pb-28 lg:pb-6" dir={lang === "ar" ? "rtl" : "ltr"}>
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">{clinic.name}</h1>
          {clinic.phone ? (
            <a
              href={`tel:${clinic.phone}`}
              className="mt-0.5 inline-flex max-w-full flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-sm text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200"
            >
              <span className="font-medium text-gray-500 dark:text-gray-500">{copy.clinicPhone}</span>
              <span dir="ltr" className="font-semibold text-gray-800 dark:text-gray-200">{clinic.phone}</span>
            </a>
          ) : null}
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="h-11 px-4 text-sm font-medium rounded-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
            onClick={() => {
              const next = lang === "ar" ? "en" : "ar";
              window.sessionStorage.setItem("portal_locale", next);
              setLang(next);
              document.documentElement.lang = next;
              document.documentElement.dir = next === "ar" ? "rtl" : "ltr";
            }}
          >
            {copy.language}
          </button>
          {submitButton("hidden lg:inline-flex")}
        </div>
      </header>

      {error && !wizardOpen ? (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
          {error}
        </p>
      ) : null}

      <form
        id={FORM_ID}
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
        className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,62fr)_minmax(0,38fr)] lg:items-start"
      >
        <section className={`${CARD_CLASS} order-2 lg:order-1`}>
          <h2 className={`${CARD_TITLE_CLASS} mb-5`}>{copy.detailsTitle}</h2>
          <div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
            <FormField label={copy.name} required hint={copy.nameHint}>
              <input
                className={fieldClass}
                value={name}
                onChange={(event) => {
                  setError(null);
                  setName(event.target.value.slice(0, PORTAL_NAME_MAX));
                }}
                required
                minLength={PORTAL_NAME_MIN}
                maxLength={PORTAL_NAME_MAX}
                autoComplete="name"
              />
            </FormField>
            <FormField label={copy.phone} required hint={copy.phoneHint}>
              <input
                className={fieldClass}
                value={phone}
                onChange={(event) => {
                  setError(null);
                  setPhone(sanitizePortalPhone(event.target.value));
                }}
                required
                inputMode="numeric"
                pattern="01[0125][0-9]{8}"
                maxLength={PORTAL_PHONE_DIGITS}
                dir="ltr"
                autoComplete="tel"
              />
            </FormField>
            <FormField label={copy.age} required>
              <input
                className={fieldClass}
                value={age}
                onChange={(event) => {
                  setError(null);
                  setAge(event.target.value.replace(/\D/g, "").slice(0, 3));
                }}
                required
                inputMode="numeric"
                placeholder={copy.agePlaceholder}
                dir="ltr"
              />
            </FormField>
            <FormField label={copy.address} required>
              <input
                className={fieldClass}
                value={address}
                onChange={(event) => {
                  setError(null);
                  setAddress(event.target.value.slice(0, 255));
                }}
                required
                minLength={3}
                maxLength={255}
                placeholder={copy.addressPlaceholder}
                autoComplete="street-address"
              />
            </FormField>
            <label className="sm:col-span-2 flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
              <Checkbox
                checked={consent}
                onChange={setConsent}
                required
              />
              <span>{copy.consent}</span>
            </label>
            <input
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="absolute h-0 w-0 opacity-0"
              value={website}
              onChange={(event) => setWebsite(event.target.value)}
            />
            {clinic.turnstile_site_key ? (
              <div className="sm:col-span-2">
                <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer />
                <div className="cf-turnstile" data-sitekey={clinic.turnstile_site_key} />
              </div>
            ) : null}
          </div>
        </section>

        <div className="order-1 space-y-5 lg:order-2">
          <section className={CARD_CLASS}>
            <h2 className={`${CARD_TITLE_CLASS} mb-4`}>{copy.selectDateTitle}</h2>
            {clinic.doctors.length > 1 ? (
              <FormField label={copy.doctor} required className="mb-4">
                <SelectMenu
                  aria-label={copy.doctor}
                  className={fieldClass}
                  value={draftDoctor}
                  onChange={(next) => {
                    setError(null);
                    setDraftDoctor(next);
                  }}
                  options={clinic.doctors.map((doctor) => ({ value: doctor.public_id, label: doctor.name }))}
                />
              </FormField>
            ) : clinic.doctors.length === 1 ? (
              <p className="mb-4 text-sm text-gray-700 dark:text-gray-300">
                <span className="text-gray-500 dark:text-gray-400">{copy.doctor}: </span>
                <span className="font-semibold">{clinic.doctors[0].name}</span>
              </p>
            ) : null}
            <input ref={calendarInputRef} readOnly aria-label={copy.date} className="hidden" />
            <div ref={calendarHostRef} className="appt-inline-calendar" />
          </section>

          <section className={CARD_CLASS}>
            <div className="mb-1 flex items-center justify-between gap-2">
              <h2 className={CARD_TITLE_CLASS}>{copy.availableTimes}</h2>
              <span className="text-xs text-gray-500 dark:text-gray-400">{selectedDateLabel}</span>
            </div>
            <p className="mb-4 text-xs text-gray-500 dark:text-gray-400">
              {copy.duration}: <span dir="ltr">{clinic.slot_minutes}</span>
            </p>
            {slotsLoading ? (
              <p className="py-6 text-center text-sm text-gray-500 dark:text-gray-400">{copy.loadingTimes}</p>
            ) : doctorTimes.length === 0 ? (
              <p className="py-6 text-center text-sm text-amber-700 dark:text-amber-400">{copy.noFreeSlots}</p>
            ) : (
              <div role="radiogroup" aria-label={copy.time} className="grid max-h-64 grid-cols-3 gap-2 overflow-y-auto pe-1">
                {doctorTimes.map((slot) => {
                  const selected = selectedId === `${slot.doctor_public_id}|${slot.start_at}`;
                  return (
                    <button
                      key={slot.start_at}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={busy && !selected}
                      onClick={() => {
                        if (!busy) void choose(slot);
                      }}
                      className={`h-10 rounded-[10px] border text-sm font-medium tabular-nums transition-colors disabled:opacity-60 ${
                        selected
                          ? "border-brand-500 bg-brand-500 text-white shadow-theme-xs"
                          : "border-gray-200 bg-white text-gray-700 hover:border-brand-300 hover:bg-brand-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:border-brand-500/50 dark:hover:bg-brand-500/10"
                      }`}
                    >
                      {slotLabel(slot.start_at)}
                    </button>
                  );
                })}
              </div>
            )}
            {hold && selectionMatches ? (
              <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
                {copy.heldFor} <HoldCountdown expiresAt={hold.expires_at} expiredLabel={copy.holdExpired} />
              </p>
            ) : null}
          </section>
        </div>
      </form>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white/95 px-4 py-3 backdrop-blur-sm dark:border-gray-800 dark:bg-gray-900/95 lg:hidden">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-3">
          <p className="min-w-0 text-xs text-gray-600 dark:text-gray-300">
            {error && !wizardOpen ? (
              <span className="text-rose-600 dark:text-rose-400">{error}</span>
            ) : hold && selectionMatches ? (
              <span className="font-medium text-gray-800 dark:text-gray-100">
                {selectedDateLabel} · {slotLabel(hold.summary.start_at)}
              </span>
            ) : (
              copy.chooseTimeFirst
            )}
          </p>
          {submitButton("inline-flex shrink-0")}
        </div>
      </div>

      {wizardOpen && result ? (
        <div className="fixed inset-0 z-[100000] flex items-center justify-center overflow-y-auto p-4 sm:p-6">
          <button
            type="button"
            aria-label={copy.close}
            className="fixed inset-0 bg-gray-800/40 backdrop-blur-sm"
            onClick={() => void closeWizard()}
          />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-[100001] flex max-h-[min(90dvh,90vh)] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-theme-lg dark:bg-gray-900"
          >
            <div className="shrink-0 border-b border-gray-100 px-6 pb-4 pt-6 dark:border-gray-800">
              <h3 className="pe-10 text-lg font-semibold text-gray-800 dark:text-white">
                {cancelled ? copy.cancelled : copy.received}
              </h3>
              <button
                type="button"
                aria-label={copy.close}
                className="absolute end-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-gray-100 text-gray-400 hover:bg-gray-200 hover:text-gray-700 dark:bg-gray-800 dark:hover:bg-gray-700 dark:hover:text-white"
                onClick={() => void closeWizard()}
              >
                <span aria-hidden="true" className="text-lg leading-none">×</span>
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto px-6 py-4">
              <p className="text-sm text-gray-700 dark:text-gray-200">
                {clinicSlotFields(result.summary.start_at, result.summary.timezone).date}
                {" · "}
                {slotLabel(result.summary.start_at)}
              </p>
              {cancelled ? null : canGraceCancel && result.grace_cancel_until ? (
                <p className="text-sm font-medium text-gray-800 dark:text-gray-100">
                  {copy.cancelWindow} <GraceCountdown until={result.grace_cancel_until} />
                </p>
              ) : (
                <p className="text-sm text-gray-600 dark:text-gray-300">{copy.cancelClosed}</p>
              )}
              {error ? <p className="text-sm text-rose-600">{error}</p> : null}
              <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-gray-100 bg-white px-0 py-4 dark:border-gray-800 dark:bg-gray-900">
                {canGraceCancel ? (
                  <button
                    type="button"
                    className="rounded-full border border-rose-300 px-4 py-2 text-sm font-medium text-rose-700 disabled:opacity-50"
                    disabled={busy}
                    onClick={() => void cancelBooking()}
                  >
                    {copy.cancel}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="rounded-full bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 dark:bg-gray-800 dark:text-gray-300"
                  onClick={() => void navigator.clipboard.writeText(`${window.location.origin}/manage/${result.manage_token}`)}
                >
                  {copy.copy}
                </button>
                <button
                  type="button"
                  className="rounded-full bg-brand-500 px-5 py-2 text-sm font-medium text-white hover:bg-brand-600"
                  onClick={() => void closeWizard()}
                >
                  {copy.close}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
