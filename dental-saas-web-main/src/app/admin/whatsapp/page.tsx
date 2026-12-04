"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import Button from "@/components/ui/button/Button";
import { platformApi, PlatformApiError } from "@/features/platform-admin/api";
import { adminFieldClassName, EmptyBlock, ErrorBlock, Field, Filters, formatWhen, LoadingBlock, Pager, Panel, Select } from "@/features/platform-admin/ui";
import { whatsappBlockedLabel } from "@/features/clinic/whatsapp/labels";
import { WhatsappClinicRow, WhatsappOverview, WhatsappSettings } from "@/features/platform-admin/whatsapp";
import { useLocale, useToast } from "@/hooks";
import { PageMeta } from "@/features/platform-admin/types";
import Checkbox from "@/components/form/input/Checkbox";
import { DateInput } from "@/components/form/DateInput";

const CONNECTION_STATUSES = ["working", "scan_qr", "starting", "stopped", "failed", "unknown", "not_assigned"] as const;
const MESSAGE_TYPES = ["confirmation", "reminder", "cancellation", "rejection"] as const;
const TYPE_COUNTS = {
  confirmation: "confirmations",
  reminder: "reminders",
  cancellation: "cancellations",
  rejection: "rejections",
} as const satisfies Record<(typeof MESSAGE_TYPES)[number], keyof WhatsappClinicRow>;

export default function WhatsappPage() {
  const { t, locale, formatNumber } = useLocale();
  const { toast } = useToast();
  const [overview, setOverview] = useState<WhatsappOverview | null>(null);
  const [items, setItems] = useState<WhatsappClinicRow[]>([]);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [page, setPage] = useState(1);
  const [clinic, setClinic] = useState("");
  const [connection, setConnection] = useState("");
  const [type, setType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<WhatsappSettings | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [summary, rows] = await Promise.all([
        platformApi.whatsappOverview({ from, to }),
        platformApi.whatsappClinics({ page, clinic_id: clinic, connection, type, from, to }),
      ]);
      setOverview(summary);
      setSettings(summary.settings);
      setItems(rows.items);
      setMeta(rows.meta);
    } catch (err) {
      setError(err instanceof PlatformApiError ? err.message : t("platformAdmin.sessionError", "Unable to load WhatsApp."));
    } finally {
      setLoading(false);
    }
  }, [clinic, connection, from, page, t, to, type]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveSettings = async (event: FormEvent) => {
    event.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      const saved = await platformApi.updateWhatsappSettings(settings);
      setSettings(saved);
      toast.success(t("platformAdmin.whatsappSaved", "WhatsApp settings saved."));
      await load();
    } catch (err) {
      toast.error(err instanceof PlatformApiError ? err.message : t("platformAdmin.requestFailed", "Could not save."));
    } finally {
      setSaving(false);
    }
  };

  const cards = overview
    ? [
        [t("platformAdmin.whatsappMessages", "Messages this month"), overview.totals.messages],
        [t("platformAdmin.whatsappConfirmations", "Confirmations"), overview.totals.confirmations],
        [t("platformAdmin.whatsappReminders", "Reminders"), overview.totals.reminders],
        [t("platformAdmin.whatsappCancellations", "Cancellations"), overview.totals.cancellations],
        [t("platformAdmin.whatsappRejections", "Rejections"), overview.totals.rejections],
        [t("platformAdmin.whatsappSent", "Sent"), overview.totals.sent],
        [t("platformAdmin.whatsappDelivered", "Delivered"), overview.totals.delivered],
        [t("platformAdmin.whatsappRead", "Read"), overview.totals.read],
        [t("platformAdmin.whatsappFailed", "Failed"), overview.totals.failed],
        [t("platformAdmin.whatsappConnected", "Connected sessions"), overview.sessions.connected],
        [t("platformAdmin.whatsappDisconnected", "Disconnected"), overview.sessions.disconnected],
        [t("platformAdmin.whatsappDisabled", "Disabled clinics"), overview.sessions.disabled],
      ]
    : [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-title-sm font-semibold text-gray-800 dark:text-white/90">{t("platformAdmin.whatsapp", "WhatsApp")}</h1>
        <p className="mt-1 text-sm text-gray-500">{t("platformAdmin.whatsappHint", "Counts come from SmileOS outgoing message records.")}</p>
        {overview?.webhook_url ? (
          <p className="mt-1 text-xs text-gray-400">
            {t("platformAdmin.whatsappWebhookUrl", "WAHA webhook")}: <span dir="ltr">{overview.webhook_url}</span>
          </p>
        ) : null}
      </div>
      {overview && !overview.server_enabled ? (
        <p className="rounded-xl border border-warning-200 bg-warning-50 px-3 py-2 text-sm text-warning-700">{t("platformAdmin.whatsappServerOff", "The server switch WHATSAPP_ENABLED is off, so nothing is sent.")}</p>
      ) : null}
      {loading && !overview ? <LoadingBlock /> : null}
      {error ? <ErrorBlock message={error} onRetry={() => void load()} /> : null}
      {overview ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {cards.map(([label, value]) => (
            <Panel key={String(label)}>
              <p className="text-xs text-gray-500">{label}</p>
              <p className="mt-1 text-2xl font-semibold text-gray-800 dark:text-white">{formatNumber(Number(value))}</p>
            </Panel>
          ))}
        </div>
      ) : null}
      {settings ? (
        <Panel title={t("platformAdmin.whatsappTemplates", "Message templates")}>
          <form className="space-y-3" onSubmit={(event) => void saveSettings(event)}>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><Checkbox checked={settings.enabled} onChange={(enabled) => setSettings({ ...settings, enabled })} />{t("platformAdmin.whatsappGlobal", "WhatsApp enabled")}</label>
              <label className="flex items-center gap-2"><Checkbox checked={settings.confirmation_enabled} onChange={(confirmation_enabled) => setSettings({ ...settings, confirmation_enabled })} />{t("platformAdmin.whatsappConfirmationSwitch", "Confirmations")}</label>
              <label className="flex items-center gap-2"><Checkbox checked={settings.reminder_enabled} onChange={(reminder_enabled) => setSettings({ ...settings, reminder_enabled })} />{t("platformAdmin.whatsappReminderSwitch", "Reminders")}</label>
            </div>
            <label className="block text-sm">
              {t("platformAdmin.whatsappConfirmationTemplate", "Confirmation")}
              <textarea className="mt-1 min-h-28 w-full rounded-lg border border-gray-200 bg-white p-3 text-sm dark:border-gray-700 dark:bg-gray-900" value={settings.confirmation_template} onChange={(event) => setSettings({ ...settings, confirmation_template: event.target.value })} />
            </label>
            <label className="block text-sm">
              {t("platformAdmin.whatsappReminderTemplate", "Reminder")}
              <textarea className="mt-1 min-h-28 w-full rounded-lg border border-gray-200 bg-white p-3 text-sm dark:border-gray-700 dark:bg-gray-900" value={settings.reminder_template} onChange={(event) => setSettings({ ...settings, reminder_template: event.target.value })} />
            </label>
            <Button size="sm" disabled={saving}>{saving ? t("platformAdmin.working", "Working...") : t("platformAdmin.save", "Save")}</Button>
          </form>
        </Panel>
      ) : null}
      <Panel title={t("platformAdmin.whatsappClinics", "Clinics")}>
        <Filters>
          <Field placeholder={t("platformAdmin.tenantId", "Tenant ID")} value={clinic} onChange={(event) => { setPage(1); setClinic(event.target.value); }} />
          <Select value={connection} onChange={(next) => { setPage(1); setConnection(next); }}>
            <option value="">{t("platformAdmin.whatsappAllConnections", "All connection statuses")}</option>
            {CONNECTION_STATUSES.map((status) => (
              <option key={status} value={status}>{t(`clinicWhatsapp.statuses.${status}`, status)}</option>
            ))}
          </Select>
          <Select value={type} onChange={(next) => { setPage(1); setType(next); }}>
            <option value="">{t("platformAdmin.whatsappAllTypes", "All message types")}</option>
            {MESSAGE_TYPES.map((value) => (
              <option key={value} value={value}>{t(`clinicWhatsapp.types.${value}`, value)}</option>
            ))}
          </Select>
          <DateInput className={adminFieldClassName} value={from} onChange={(value) => { setPage(1); setFrom(value); }} aria-label={t("common.dateFrom", "Date From")} />
          <DateInput className={adminFieldClassName} value={to} onChange={(value) => { setPage(1); setTo(value); }} aria-label={t("common.dateTo", "Date To")} />
        </Filters>
        {loading ? <LoadingBlock /> : items.length === 0 ? <EmptyBlock title={t("platformAdmin.whatsappEmpty", "No clinics")} description={t("platformAdmin.whatsappEmptyHint", "Clinics appear here after they exist on the platform.")} /> : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="text-start text-xs text-gray-500">
                <tr>
                  <th className="px-2 py-2 text-start">{t("platformAdmin.clinic", "Clinic")}</th>
                  <th className="px-2 py-2 text-start">{t("platformAdmin.session", "Session")}</th>
                  <th className="px-2 py-2 text-start">{t("platformAdmin.status", "Status")}</th>
                  <th className="px-2 py-2 text-start">{t("platformAdmin.whatsappMessages", "Messages")}</th>
                  <th className="px-2 py-2 text-start">{t("platformAdmin.whatsappFailed", "Failed")}</th>
                  <th className="px-2 py-2 text-start">{t("platformAdmin.lastMessage", "Last message")}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => (
                  <tr key={row.tenant_id} className="border-t border-gray-100 dark:border-gray-800">
                    <td className="px-2 py-2">
                      <Link className="font-medium text-brand-600 dark:text-brand-400" href={`/admin/whatsapp/${row.tenant_id}`}>{row.clinic_name}</Link>
                      <span className="block text-xs text-gray-400">{row.tenant_id}</span>
                    </td>
                    <td className="px-2 py-2">{row.session_name ?? "—"}<span className="block text-xs text-gray-400">{row.phone_masked ?? ""}</span></td>
                    <td className="px-2 py-2">
                      {t(`clinicWhatsapp.statuses.${row.connection_status}`, row.connection_status)}
                      {row.enabled ? "" : ` · ${t("platformAdmin.off", "off")}`}
                      {row.sending_blocked_by ? (
                        <span className="block text-xs text-gray-400">{whatsappBlockedLabel(t, row.sending_blocked_by)}</span>
                      ) : null}
                    </td>
                    <td className="px-2 py-2">
                      {formatNumber(row.messages)}
                      <span className="block text-xs text-gray-400">
                        {MESSAGE_TYPES.map((value) => `${t(`clinicWhatsapp.types.${value}`, value)} ${formatNumber(row[TYPE_COUNTS[value]])}`).join(" · ")}
                      </span>
                    </td>
                    <td className="px-2 py-2">{formatNumber(row.failed)}</td>
                    <td className="px-2 py-2">{formatWhen(row.last_message_at, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {meta ? <Pager meta={meta} onPage={setPage} /> : null}
      </Panel>
    </div>
  );
}
