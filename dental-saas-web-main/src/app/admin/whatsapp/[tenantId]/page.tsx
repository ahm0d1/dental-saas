"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import Button from "@/components/ui/button/Button";
import { platformApi, PlatformApiError } from "@/features/platform-admin/api";
import { ConfirmDialog, ErrorBlock, Field, formatWhen, LoadingBlock, Panel } from "@/features/platform-admin/ui";
import { WhatsappAccountState, WhatsappClinicRow, WhatsappMessageRow } from "@/features/platform-admin/whatsapp";
import { useLocale, useToast } from "@/hooks";
import { whatsappBlockedLabel, whatsappReasonLabel, whatsappStatusLabel } from "@/features/clinic/whatsapp/labels";
import Checkbox from "@/components/form/input/Checkbox";

export default function WhatsappClinicPage() {
  const params = useParams<{ tenantId: string }>();
  const { t, locale } = useLocale();
  const { toast } = useToast();
  const [clinic, setClinic] = useState<WhatsappClinicRow | null>(null);
  const [sessionName, setSessionName] = useState("");
  const [limit, setLimit] = useState("");
  const [messages, setMessages] = useState<WhatsappMessageRow[]>([]);
  const [qr, setQr] = useState<string | null>(null);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [detail, history] = await Promise.all([
        platformApi.whatsappClinic(params.tenantId),
        platformApi.whatsappMessages(params.tenantId),
      ]);
      setClinic(detail.clinic);
      setSessionName(detail.clinic.session_name ?? "");
      setLimit(detail.clinic.monthly_limit === null ? "" : String(detail.clinic.monthly_limit));
      setMessages(history.items);
    } catch (err) {
      setError(err instanceof PlatformApiError ? err.message : t("platformAdmin.sessionError", "Unable to load this clinic."));
    } finally {
      setLoading(false);
    }
  }, [params.tenantId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const applyAccount = (account: WhatsappAccountState) => {
    setClinic((current) => current ? {
      ...current,
      session_name: account.session_name,
      phone_masked: account.phone_masked,
      connection_status: account.connection_status,
      enabled: account.enabled,
      confirmation_enabled: account.confirmation_enabled,
      reminder_enabled: account.reminder_enabled,
      monthly_limit: account.monthly_limit,
      last_error: account.last_error,
    } : current);
    setSessionName(account.session_name);
  };

  const run = async (action: () => Promise<WhatsappAccountState>) => {
    setBusy(true);
    try {
      applyAccount(await action());
      // What stops sending depends on the change just made, so read it again.
      void platformApi.whatsappClinic(params.tenantId)
        .then((detail) => setClinic((current) => current ? { ...current, sending_blocked_by: detail.clinic.sending_blocked_by } : current))
        .catch(() => undefined);
      toast.success(t("platformAdmin.whatsappSaved", "WhatsApp settings saved."));
    } catch (err) {
      toast.error(err instanceof PlatformApiError ? err.message : t("platformAdmin.requestFailed", "Request failed."));
    } finally {
      setBusy(false);
    }
  };

  if (loading && !clinic) return <LoadingBlock />;
  if (error) return <ErrorBlock message={error} onRetry={() => void load()} />;
  if (!clinic) return null;

  return (
    <div className="space-y-5">
      <div>
        <Link href="/admin/whatsapp" className="text-sm text-brand-600">{t("platformAdmin.whatsapp", "WhatsApp")}</Link>
        <h1 className="mt-1 text-title-sm font-semibold text-gray-800 dark:text-white/90">{clinic.clinic_name}</h1>
        <p className="text-xs text-gray-400">{clinic.tenant_id}</p>
      </div>
      <Panel title={t("platformAdmin.session", "Session")}>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-sm">
            {t("platformAdmin.sessionName", "WAHA session name")}
            <Field className="mt-1 w-full" value={sessionName} onChange={(event) => setSessionName(event.target.value)} />
          </label>
          <label className="text-sm">
            {t("platformAdmin.monthlyLimit", "Monthly limit (empty = unlimited)")}
            <Field className="mt-1 w-full" inputMode="numeric" value={limit} onChange={(event) => setLimit(event.target.value)} />
          </label>
        </div>
        <p className="mt-3 text-sm text-gray-500">{t("platformAdmin.status", "Status")}: {t(`clinicWhatsapp.statuses.${clinic.connection_status}`, clinic.connection_status)} · <span dir="ltr">{clinic.phone_masked ?? t("platformAdmin.notConnected", "Not connected")}</span></p>
        {clinic.sending_blocked_by ? (
          <p className="mt-2 text-sm text-warning-700 dark:text-warning-400">
            {t("clinicWhatsapp.notSending", "Messages are not being sent")}: {whatsappBlockedLabel(t, clinic.sending_blocked_by)}
          </p>
        ) : null}
        {clinic.last_error ? <p className="mt-2 text-sm text-error-600 dark:text-error-400">{clinic.last_error}</p> : null}
        <div className="mt-3 flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2"><Checkbox checked={clinic.enabled} onChange={(enabled) => setClinic({ ...clinic, enabled })} />{t("platformAdmin.whatsappGlobal", "Enabled")}</label>
          <label className="flex items-center gap-2"><Checkbox checked={clinic.confirmation_enabled} onChange={(confirmation_enabled) => setClinic({ ...clinic, confirmation_enabled })} />{t("platformAdmin.whatsappConfirmationSwitch", "Confirmations")}</label>
          <label className="flex items-center gap-2"><Checkbox checked={clinic.reminder_enabled} onChange={(reminder_enabled) => setClinic({ ...clinic, reminder_enabled })} />{t("platformAdmin.whatsappReminderSwitch", "Reminders")}</label>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button size="sm" disabled={busy} onClick={() => void run(() => platformApi.updateWhatsappClinic(clinic.tenant_id, {
            enabled: clinic.enabled,
            confirmation_enabled: clinic.confirmation_enabled,
            reminder_enabled: clinic.reminder_enabled,
            session_name: sessionName,
            monthly_limit: limit.trim() === "" ? null : Number(limit),
          }))}>{t("platformAdmin.save", "Save")}</Button>
          <Button size="sm" variant="outline" disabled={busy || sessionName.trim() === ""} onClick={() => void run(() => platformApi.createWhatsappSession(clinic.tenant_id, sessionName.trim()))}>{t("platformAdmin.createSession", "Create session")}</Button>
          <Button size="sm" variant="outline" disabled={busy || !clinic.session_name} onClick={() => void run(() => platformApi.refreshWhatsappSession(clinic.tenant_id))}>{t("platformAdmin.refresh", "Refresh status")}</Button>
          <Button size="sm" variant="outline" disabled={busy || !clinic.session_name} onClick={() => void platformApi.whatsappQr(clinic.tenant_id).then((result) => setQr(result.image)).catch((err: unknown) => toast.error(err instanceof PlatformApiError ? err.message : "QR failed"))}>{t("platformAdmin.showQr", "Show QR")}</Button>
          <Button size="sm" variant="outline" disabled={busy || !clinic.session_name} onClick={() => setLogoutOpen(true)}>{t("platformAdmin.disconnect", "Disconnect")}</Button>
        </div>
        {qr ? <img src={qr} alt={t("platformAdmin.qrAlt", "WhatsApp QR code")} className="mt-4 h-56 w-56 rounded-xl border border-gray-200 bg-white p-2" /> : null}
      </Panel>
      <Panel title={t("platformAdmin.messageHistory", "Message history")}>
        {messages.length === 0 ? <p className="text-sm text-gray-500">{t("platformAdmin.noMessages", "No messages yet.")}</p> : (
          <div className="space-y-3">
            {messages.map((message) => (
              <article key={message.id} className="rounded-xl border border-gray-200 p-3 text-sm dark:border-gray-800">
                <p className="font-medium">{t(`clinicWhatsapp.types.${message.type}`, message.type)} · {whatsappStatusLabel(t, message.status)} · <span dir="ltr">{message.phone_masked ?? "—"}</span></p>
                <p className="mt-1 text-xs text-gray-400">
                  {formatWhen(message.sent_at ?? message.scheduled_at, locale)}
                  {message.skip_reason ? ` · ${whatsappReasonLabel(t, message.skip_reason)}` : ""}
                </p>
                {message.error ? <p className="mt-0.5 text-xs text-gray-400" dir="ltr">{message.error}</p> : null}
              </article>
            ))}
          </div>
        )}
      </Panel>
      <ConfirmDialog
        open={logoutOpen}
        title={t("platformAdmin.disconnect", "Disconnect")}
        warning={t("platformAdmin.disconnectWarning", "This logs the clinic number out of its WAHA session. Patients will not receive messages until it is linked again.")}
        confirmLabel={t("platformAdmin.disconnect", "Disconnect")}
        busy={busy}
        onClose={() => setLogoutOpen(false)}
        onConfirm={() => {
          setLogoutOpen(false);
          void run(() => platformApi.logoutWhatsappSession(clinic.tenant_id));
        }}
      />
    </div>
  );
}
