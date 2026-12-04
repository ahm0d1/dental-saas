"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useRole, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { whatsappBlockedLabel, whatsappReasonLabel, whatsappStatusLabel } from "@/features/clinic/whatsapp/labels";
import {
  clinicWhatsappApi,
  ClinicWhatsappOverview,
} from "@/features/clinic/whatsapp/api";

const primaryBtn =
  "inline-flex h-10 items-center justify-center rounded-lg bg-brand-500 px-3 text-sm font-medium text-white transition-colors hover:bg-brand-600 disabled:opacity-50";
const quietBtn =
  "inline-flex h-10 items-center justify-center rounded-lg border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200 dark:hover:bg-gray-800";

function statusTone(status: string | undefined): string {
  if (status === "working") return "bg-success-50 text-success-700 dark:bg-success-500/10 dark:text-success-400";
  if (status === "scan_qr" || status === "starting") return "bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200";
  if (status === "failed") return "bg-error-50 text-error-600 dark:bg-error-500/10 dark:text-error-400";
  return "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300";
}

export default function ClinicWhatsappPage() {
  const { t, formatNumber, formatDateTime } = useLocale();
  const { toast } = useToast();
  const { isOwner } = useRole();
  const [data, setData] = useState<ClinicWhatsappOverview | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const qrTimer = useRef<number | null>(null);
  const alive = useRef(true);

  const clearQrTimer = () => {
    if (qrTimer.current !== null) {
      window.clearInterval(qrTimer.current);
      qrTimer.current = null;
    }
  };

  const startQrPoll = () => {
    clearQrTimer();
    let tries = 0;
    const id = window.setInterval(() => {
      tries += 1;
      if (tries > 5) {
        window.clearInterval(id);
        if (qrTimer.current === id) qrTimer.current = null;
        return;
      }
      const last = tries === 5;
      void (async () => {
        let stop = last;
        try {
          const overview = await clinicWhatsappApi.show();
          if (!alive.current) return;
          setData(overview);
          if (overview.account?.status === "working") {
            stop = true;
          } else {
            const result = await clinicWhatsappApi.qr();
            if (!alive.current) return;
            if (result.image) {
              setQr(result.image);
              stop = true;
            }
          }
        } catch {
          if (!alive.current) return;
        }
        if (stop) {
          window.clearInterval(id);
          if (qrTimer.current === id) qrTimer.current = null;
        }
      })();
    }, 2000);
    qrTimer.current = id;
  };

  const load = useCallback(async () => {
    try {
      setData(await clinicWhatsappApi.show());
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("clinicWhatsapp.loadError", "Could not load WhatsApp."));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    alive.current = true;
    if (isOwner) void load();
    else setLoading(false);
    return () => {
      alive.current = false;
      if (qrTimer.current !== null) {
        window.clearInterval(qrTimer.current);
        qrTimer.current = null;
      }
    };
  }, [isOwner, load]);

  const run = async (action: () => Promise<ClinicWhatsappOverview>) => {
    setBusy(true);
    try {
      setData(await action());
      setError(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("clinicWhatsapp.requestFailed", "Request failed."));
    } finally {
      setBusy(false);
    }
  };

  const connect = async () => {
    setBusy(true);
    setQr(null);
    try {
      const overview = await clinicWhatsappApi.connect();
      setData(overview);
      setError(null);
      const status = overview.account?.status;
      if (status === "starting" || status === "scan_qr") startQrPoll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("clinicWhatsapp.requestFailed", "Request failed."));
    } finally {
      setBusy(false);
    }
  };

  if (!isOwner) {
    return (
      <div className="p-6 text-sm text-gray-600 dark:text-gray-300">
        {t("clinicWhatsapp.forbidden", "Only the clinic owner can manage WhatsApp.")}
      </div>
    );
  }

  const usage = data?.usage;
  const account = data?.account;
  const connected = account?.status === "working";
  const remainingLabel = usage?.unlimited
    ? t("clinicWhatsapp.unlimited", "Unlimited")
    : formatNumber(usage?.remaining ?? 0);
  const statusKey = account?.status ?? "not_assigned";
  const blockedLabel = whatsappBlockedLabel(t, data?.sending_blocked_by);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 p-4 sm:p-6">
      <div>
        <h1 className="text-xl font-semibold text-gray-900 dark:text-white">{t("nav.whatsapp", "WhatsApp")}</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          {t("clinicWhatsapp.subtitle", "Connect this clinic's WhatsApp number and see how many messages were used this month.")}
        </p>
      </div>

      {loading ? <p className="text-sm text-gray-500">{t("common.loading", "Loading...")}</p> : null}
      {error ? <p className="rounded-xl bg-error-50 px-3 py-2 text-sm text-error-600 dark:bg-error-500/10 dark:text-error-400">{error}</p> : null}

      {data && !data.configured ? (
        <p className="rounded-xl border border-warning-200 bg-warning-50 px-3 py-2 text-sm text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-400">
          {t("clinicWhatsapp.notConfigured", "WhatsApp is not configured on the server yet, so this clinic cannot connect a number.")}
        </p>
      ) : null}

      <section className="rounded-md border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-gray-900 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm text-gray-500">{t("clinicWhatsapp.connection", "Connection")}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${statusTone(statusKey)}`}>
                {t(`clinicWhatsapp.statuses.${statusKey}`, statusKey)}
              </span>
              {account?.phone_masked ? (
                <span className="text-sm text-gray-700 dark:text-gray-200" dir="ltr">{account.phone_masked}</span>
              ) : null}
            </div>
            {data?.configured && blockedLabel ? (
              <p className="mt-2 text-sm text-warning-700">
                {t("clinicWhatsapp.notSending", "Messages are not being sent")}: {blockedLabel}
              </p>
            ) : null}
            {account?.last_error ? (
              <p className="mt-2 text-sm text-error-600 dark:text-error-400">
                {t("clinicWhatsapp.connectionProblem", "Could not reach WhatsApp. Try Reconnect or Refresh status.")}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || !data?.configured}
              onClick={() => void connect()}
              className={primaryBtn}
            >
              {account ? t("clinicWhatsapp.reconnect", "Reconnect") : t("clinicWhatsapp.connect", "Connect WhatsApp")}
            </button>
            <button type="button" disabled={busy || !account} onClick={() => void run(clinicWhatsappApi.refresh)} className={quietBtn}>
              {t("clinicWhatsapp.refresh", "Refresh status")}
            </button>
            <button
              type="button"
              disabled={busy || !account || connected}
              onClick={() => void clinicWhatsappApi.qr().then((result) => setQr(result.image)).catch((err: unknown) => toast.error(err instanceof ApiError ? err.message : "QR failed"))}
              className={quietBtn}
            >
              {t("clinicWhatsapp.showQr", "Show QR")}
            </button>
            <button
              type="button"
              disabled={busy || !account}
              onClick={() => setConfirmLogout(true)}
              className={`${quietBtn} text-error-600`}
            >
              {t("clinicWhatsapp.disconnect", "Disconnect")}
            </button>
          </div>
        </div>
        {qr ? (
          <img
            src={qr}
            alt={t("clinicWhatsapp.qrAlt", "WhatsApp QR code")}
            className="mt-4 h-56 w-56 rounded-md border border-gray-200 bg-white p-2"
          />
        ) : null}
        {confirmLogout ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-gray-50 px-3 py-3 text-sm dark:bg-gray-800/60">
            <p className="text-gray-700 dark:text-gray-200">{t("clinicWhatsapp.disconnectConfirm", "Disconnect this clinic's WhatsApp number?")}</p>
            <div className="flex gap-2">
              <button
                type="button"
                className="inline-flex h-9 items-center rounded-lg bg-error-500 px-3 text-sm font-medium text-white"
                onClick={() => {
                  setConfirmLogout(false);
                  setQr(null);
                  void run(clinicWhatsappApi.logout);
                }}
              >
                {t("clinicWhatsapp.disconnect", "Disconnect")}
              </button>
              <button type="button" className={quietBtn} onClick={() => setConfirmLogout(false)}>
                {t("common.cancel", "Cancel")}
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {usage ? (
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            [t("clinicWhatsapp.used", "Used this month"), formatNumber(usage.used)],
            [t("clinicWhatsapp.remaining", "Remaining"), remainingLabel],
            [t("clinicWhatsapp.confirmations", "Confirmations"), formatNumber(usage.confirmations)],
            [t("clinicWhatsapp.reminders", "Reminders"), formatNumber(usage.reminders)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-md border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-gray-900">
              <p className="text-xs text-gray-500">{label}</p>
              <p className="mt-1 text-2xl font-semibold text-gray-900 dark:text-white">{value}</p>
            </div>
          ))}
          <p className="sm:col-span-2 xl:col-span-4 text-xs text-gray-500">
            {t("clinicWhatsapp.failed", "Failed")} {formatNumber(usage.failed)}
            {" · "}
            {t("clinicWhatsapp.limit", "Monthly limit")}{" "}
            {usage.unlimited ? t("clinicWhatsapp.unlimited", "Unlimited") : formatNumber(usage.limit ?? 0)}
          </p>
        </section>
      ) : null}

      <section className="overflow-hidden rounded-md border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
        <header className="border-b border-gray-100 px-4 py-3 dark:border-gray-800 sm:px-5">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white">{t("clinicWhatsapp.history", "Recent messages")}</h2>
        </header>
        {data && data.messages.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-gray-500 sm:px-5">
            {t("clinicWhatsapp.noMessages", "No WhatsApp messages yet. A confirmation is recorded here after reception confirms an online booking.")}
          </p>
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {data?.messages.map((message) => (
              <li key={message.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
                <div>
                  <p className="text-sm font-medium text-gray-900 dark:text-white">
                    {t(`clinicWhatsapp.types.${message.type}`, message.type)}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500" dir="ltr">
                    {message.phone_masked ?? ""}
                    {message.phone_masked ? " · " : ""}
                    {formatDateTime(message.sent_at ?? message.scheduled_at)}
                    {message.skip_reason ? ` · ${whatsappReasonLabel(t, message.skip_reason)}` : ""}
                  </p>
                </div>
                <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${statusTone(message.status === "failed" ? "failed" : message.status === "sent" || message.status === "delivered" || message.status === "read" ? "working" : "unknown")}`}>
                  {whatsappStatusLabel(t, message.status)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
