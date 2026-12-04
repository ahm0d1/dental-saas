"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { portalAcceptLanguage, portalCopy, PortalLocale, setPortalAcceptLanguage } from "./portalCopy";
import { PublicSlotCalendar } from "./PublicSlotCalendar";

type ManageView = {
  doctor_name: string | null;
  start_at: string;
  timezone: string;
  status: string;
  phone: string | null;
  can_cancel: boolean;
  can_reschedule: boolean;
};

type Slot = { doctor_public_id: string; doctor_name: string; start_at: string };

function localDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function PublicManage() {
  const params = useParams<{ token: string }>();
  const [lang, setLang] = useState<PortalLocale>("ar");
  const copy = portalCopy[lang];
  const [view, setView] = useState<ManageView | null>(null);
  const [missing, setMissing] = useState(false);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [picking, setPicking] = useState(false);
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [message, setMessage] = useState<string | null>(null);

  const load = async () => {
    const response = await fetch(`/api/public/manage/${params.token}`, {
      credentials: "include",
      headers: { Accept: "application/json", "Accept-Language": portalAcceptLanguage() },
    });
    if (!response.ok) {
      setMissing(true);
      return;
    }
    const body = (await response.json()) as { data: ManageView };
    setView(body.data);
  };

  useEffect(() => {
    if (!picking) return;
    const day = localDate(currentDate);
    const query = new URLSearchParams({ from: day, to: day });
    let cancelled = false;
    void fetch(`/api/public/manage/${params.token}/availability?${query}`, {
      credentials: "include",
      headers: { Accept: "application/json", "Accept-Language": portalAcceptLanguage() },
    })
      .then((response) => response.json())
      .then((body: { data?: Slot[] }) => {
        if (!cancelled) setSlots(Array.isArray(body.data) ? body.data : []);
      })
      .catch(() => {
        if (!cancelled) setSlots([]);
      });
    return () => {
      cancelled = true;
    };
  }, [picking, currentDate, params.token]);

  useEffect(() => {
    const saved = window.sessionStorage.getItem("portal_locale") === "en" ? "en" : "ar";
    setPortalAcceptLanguage(saved);
    setLang(saved);
    document.documentElement.lang = saved;
    document.documentElement.dir = saved === "ar" ? "rtl" : "ltr";
    void load();
    // The token in the route is the capability for this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.token]);

  if (missing) return <main className="mx-auto max-w-lg p-6 text-center">{copy.unavailable}</main>;
  if (!view) return <main className="mx-auto max-w-lg p-6">{copy.loading}</main>;

  return (
    <main className="mx-auto w-full max-w-[1400px] min-w-0 space-y-4 p-3 sm:p-6" dir={lang === "ar" ? "rtl" : "ltr"}>
      <h1 className="text-2xl font-semibold">{view.doctor_name}</h1>
      <p>
        {new Date(view.start_at).toLocaleString(lang === "ar" ? "ar-EG" : "en-GB", { timeZone: view.timezone, hour12: true })}
      </p>
      <p className="text-sm text-gray-500">{view.status}</p>
      {view.phone ? <p className="text-sm">{view.phone}</p> : null}
      {view.status === "pending_confirmation" && !view.can_cancel ? (
        <p className="text-sm text-gray-600">{copy.cancelClosed}</p>
      ) : null}
      {message ? <p className="text-sm">{message}</p> : null}
      {view.can_cancel ? (
        <button
          type="button"
          className="rounded-lg border px-4 py-2"
          onClick={async () => {
            const response = await fetch(`/api/public/manage/${params.token}/cancel`, {
              method: "POST",
              credentials: "include",
              headers: { Accept: "application/json", "Accept-Language": portalAcceptLanguage() },
            });
            const body = (await response.json()) as { data?: ManageView; message?: string };
            if (body.data) setView(body.data);
            else setMessage(body.message ?? copy.unavailable);
          }}
        >
          {copy.cancel}
        </button>
      ) : null}
      {view.can_reschedule ? (
        <button
          type="button"
          className="rounded-lg border px-4 py-2"
          onClick={() => setPicking((open) => !open)}
        >
          {copy.reschedule}
        </button>
      ) : null}
      {picking ? (
        <PublicSlotCalendar
          title={copy.reschedule}
          slots={slots}
          timezone={view.timezone}
          lang={lang}
          currentDate={currentDate}
          onCurrentDateChange={setCurrentDate}
          onSelect={(slot) => {
            void (async () => {
              const response = await fetch(`/api/public/manage/${params.token}/reschedule`, {
                method: "POST",
                credentials: "include",
                headers: {
                  "Content-Type": "application/json",
                  Accept: "application/json",
                  "Accept-Language": portalAcceptLanguage(),
                },
                body: JSON.stringify({ doctor_public_id: slot.doctor_public_id, start_at: slot.start_at }),
              });
              const body = (await response.json()) as { data?: ManageView; message?: string };
              if (body.data) {
                setView(body.data);
                setSlots([]);
                setPicking(false);
              } else setMessage(body.message ?? copy.unavailable);
            })();
          }}
        />
      ) : null}
    </main>
  );
}
