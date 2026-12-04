"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { FormField } from "@/components/common/FormField";
import Badge from "@/components/ui/badge/Badge";
import Button from "@/components/ui/button/Button";
import { Modal } from "@/components/ui/modal";
import { useLocale, useToast } from "@/hooks";
import { platformApi, PlatformApiError } from "./api";
import {
  currentSubscription,
  dateOnly,
  isKnownPlan,
  planUserLimit,
  subscriptionEnded,
  subscriptionPlans,
  subscriptionStatuses,
  todayDate,
} from "./subscriptions";
import { PlatformSubscription, SubscriptionInput } from "./types";
import { adminFieldClassName, ConfirmDialog, EmptyBlock, ErrorBlock, LoadingBlock, Panel, Select } from "./ui";
import { DateInput } from "@/components/form/DateInput";

type FieldErrors = Record<string, string[]>;

const emptyForm: SubscriptionInput = { plan_type: "solo", status: "active", start_date: "", end_date: "", notes: "" };

function statusColor(status: string): "success" | "error" | "info" | "warning" {
  if (status === "active") return "success";
  if (status === "expired") return "error";
  if (status === "trial") return "info";
  return "warning";
}

export function SubscriptionPanel({ clinicId, activeUsers }: { clinicId: string; activeUsers: number }) {
  const { t, formatDate, formatNumber } = useLocale();
  const { toast } = useToast();
  const [items, setItems] = useState<PlatformSubscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<PlatformSubscription | "new" | null>(null);
  const [form, setForm] = useState<SubscriptionInput>(emptyForm);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [paying, setPaying] = useState<PlatformSubscription | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    platformApi.subscriptions(clinicId)
      .then((result) => setItems(result.items))
      .catch((err: unknown) => setError(err instanceof PlatformApiError && err.message ? err.message : t("platformAdmin.subscriptionLoadError", "Could not load subscriptions.")))
      .finally(() => setLoading(false));
  }, [clinicId, t]);

  useEffect(() => { load(); }, [load]);

  const day = (value: string | null | undefined) => formatDate(dateOnly(value), { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
  const planLabel = (plan: string) => (isKnownPlan(plan) ? t(`platformAdmin.subscriptionPlans.${plan}`, plan) : plan);
  const statusLabel = (status: string) => t(`platformAdmin.subscriptionStatuses.${status}`, status);

  const openNew = () => {
    setForm(emptyForm);
    setErrors({});
    setEditing("new");
  };

  const openEdit = (item: PlatformSubscription) => {
    setForm({
      plan_type: item.plan_type,
      status: item.status,
      start_date: dateOnly(item.start_date),
      end_date: dateOnly(item.end_date),
      notes: item.notes ?? "",
    });
    setErrors({});
    setEditing(item);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (editing === null) return;
    setSaving(true);
    setErrors({});
    // Start and end always go together: the API checks end >= start against the request.
    const body: SubscriptionInput = { ...form, notes: form.notes?.trim() ? form.notes.trim() : null };
    try {
      if (editing === "new") {
        await platformApi.createSubscription(clinicId, body);
      } else {
        await platformApi.updateSubscription(editing.id, body);
      }
      toast.success(t("platformAdmin.subscriptionSaved", "Subscription saved."));
      setEditing(null);
      load();
    } catch (err: unknown) {
      if (err instanceof PlatformApiError && err.status === 422 && err.errors && Object.keys(err.errors).length > 0) {
        setErrors(err.errors);
      } else {
        toast.error(err instanceof PlatformApiError && err.message ? err.message : t("platformAdmin.subscriptionSaveFailed", "Could not save the subscription."));
      }
    } finally {
      setSaving(false);
    }
  };

  const markPaid = async () => {
    if (!paying) return;
    setSaving(true);
    try {
      await platformApi.markSubscriptionPaid(paying.id);
      toast.success(t("platformAdmin.subscriptionMarkedPaid", "Payment recorded."));
      setPaying(null);
      load();
    } catch (err: unknown) {
      toast.error(err instanceof PlatformApiError && err.message ? err.message : t("platformAdmin.subscriptionSaveFailed", "Could not save the subscription."));
    } finally {
      setSaving(false);
    }
  };

  const today = todayDate();
  const current = currentSubscription(items, today);
  const earlier = items.filter((item) => item.id !== current?.id);
  const limit = current ? planUserLimit(current.plan_type) : null;
  const overLimit = limit !== null && activeUsers > limit;

  return (
    <Panel
      title={t("platformAdmin.subscriptionTitle", "Subscription")}
      action={<Button size="sm" onClick={openNew}>{t("platformAdmin.subscriptionNew", "New subscription")}</Button>}
    >
      {loading ? <LoadingBlock /> : error ? <ErrorBlock message={error} onRetry={load} /> : !current ? (
        <EmptyBlock
          title={t("platformAdmin.subscriptionNone", "No subscription yet")}
          description={t("platformAdmin.subscriptionNoneHint", "Add the clinic's plan and period to track renewals.")}
        />
      ) : (
        <div className="space-y-4">
          <div>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">{t("platformAdmin.subscriptionCurrent", "Current subscription")}</h3>
              <Badge size="sm" color={statusColor(current.status)}>{statusLabel(current.status)}</Badge>
              {subscriptionEnded(current, today) && current.status !== "expired" && (
                <Badge size="sm" color="warning">{t("platformAdmin.subscriptionEnded", "Period ended")}</Badge>
              )}
            </div>
            <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-gray-500">{t("platformAdmin.subscriptionPlan", "Plan")}</dt>
                <dd className="font-semibold">{planLabel(current.plan_type)}</dd>
              </div>
              <div>
                <dt className="text-gray-500">{t("platformAdmin.subscriptionStart", "Start date")} – {t("platformAdmin.subscriptionEnd", "End date")}</dt>
                <dd className="font-semibold">
                  {t("platformAdmin.subscriptionPeriod", "{start} to {end}").replace("{start}", day(current.start_date)).replace("{end}", day(current.end_date))}
                </dd>
              </div>
              <div>
                <dt className="text-gray-500">{t("platformAdmin.subscriptionPayment", "Payment")}</dt>
                <dd className="font-semibold">
                  {current.marked_paid_at
                    ? t("platformAdmin.subscriptionPaidAt", "Paid on {date}").replace("{date}", formatDate(current.marked_paid_at))
                    : t("platformAdmin.subscriptionNotPaid", "No payment recorded")}
                </dd>
              </div>
              <div>
                <dt className="text-gray-500">{t("platformAdmin.subscriptionUsers", "Users / plan limit")}</dt>
                <dd className={`font-semibold ${overLimit ? "text-error-600 dark:text-error-400" : ""}`}>
                  {formatNumber(activeUsers)} / {limit === null ? "—" : formatNumber(limit)}
                  {overLimit && <span className="ms-2 text-xs font-medium">{t("platformAdmin.subscriptionOverLimit", "Above the plan limit")}</span>}
                </dd>
              </div>
            </dl>
            {current.notes && <p className="mt-3 text-sm text-gray-600 dark:text-gray-300">{current.notes}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => openEdit(current)}>{t("platformAdmin.subscriptionEdit", "Edit subscription")}</Button>
              <Button size="sm" onClick={() => setPaying(current)}>{t("platformAdmin.subscriptionMarkPaid", "Mark as paid")}</Button>
            </div>
          </div>
          {earlier.length > 0 && (
            <div className="border-t border-gray-100 pt-4 dark:border-gray-800">
              <h3 className="mb-2 text-sm font-semibold text-gray-800 dark:text-white/90">{t("platformAdmin.subscriptionHistory", "Earlier subscriptions")}</h3>
              <ul className="divide-y divide-gray-100 text-sm dark:divide-gray-800">
                {earlier.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      {planLabel(item.plan_type)} · {t("platformAdmin.subscriptionPeriod", "{start} to {end}").replace("{start}", day(item.start_date)).replace("{end}", day(item.end_date))}
                    </span>
                    <span className="flex items-center gap-2">
                      <Badge size="sm" color={statusColor(item.status)}>{statusLabel(item.status)}</Badge>
                      <Button size="sm" variant="outline" onClick={() => openEdit(item)}>{t("platformAdmin.subscriptionEdit", "Edit subscription")}</Button>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <Modal isOpen={editing !== null} onClose={() => { if (!saving) setEditing(null); }} className="max-w-lg p-5 sm:p-6">
        <h3 className="pe-12 text-lg font-semibold text-gray-800 dark:text-white">
          {editing === "new" ? t("platformAdmin.subscriptionNew", "New subscription") : t("platformAdmin.subscriptionEdit", "Edit subscription")}
        </h3>
        <form onSubmit={(event) => void save(event)} className="mt-4 grid gap-3 sm:grid-cols-2">
          <FormField label={t("platformAdmin.subscriptionPlan", "Plan")} required error={errors.plan_type}>
            <Select value={form.plan_type} onChange={(plan_type) => setForm({ ...form, plan_type })} aria-label={t("platformAdmin.subscriptionPlan", "Plan")}>
              {!isKnownPlan(form.plan_type) && <option value={form.plan_type}>{form.plan_type}</option>}
              {subscriptionPlans.map((plan) => <option key={plan.key} value={plan.key}>{planLabel(plan.key)}</option>)}
            </Select>
          </FormField>
          <FormField label={t("platformAdmin.subscriptionStatus", "Status")} required error={errors.status}>
            <Select value={form.status} onChange={(status) => setForm({ ...form, status })} aria-label={t("platformAdmin.subscriptionStatus", "Status")}>
              {subscriptionStatuses.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}
            </Select>
          </FormField>
          <FormField label={t("platformAdmin.subscriptionStart", "Start date")} required error={errors.start_date}>
            <DateInput className={`${adminFieldClassName} w-full`} value={form.start_date} onChange={(start_date) => setForm({ ...form, start_date })} required aria-label={t("platformAdmin.subscriptionStart", "Start date")} />
          </FormField>
          <FormField label={t("platformAdmin.subscriptionEnd", "End date")} required error={errors.end_date}>
            <DateInput className={`${adminFieldClassName} w-full`} value={form.end_date} min={form.start_date || undefined} onChange={(end_date) => setForm({ ...form, end_date })} required aria-label={t("platformAdmin.subscriptionEnd", "End date")} />
          </FormField>
          <FormField label={t("platformAdmin.subscriptionNotes", "Notes")} error={errors.notes} className="sm:col-span-2">
            <textarea
              value={form.notes ?? ""}
              onChange={(event) => setForm({ ...form, notes: event.target.value })}
              maxLength={1000}
              rows={3}
              aria-label={t("platformAdmin.subscriptionNotes", "Notes")}
              className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 outline-none focus:border-brand-400 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
            />
          </FormField>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              disabled={saving}
              className="inline-flex items-center justify-center rounded-lg px-4 py-3 text-sm font-medium text-gray-700 ring-1 ring-inset ring-gray-200 hover:bg-gray-50 disabled:opacity-50 dark:text-gray-300 dark:ring-gray-700"
            >
              {t("common.cancel", "Cancel")}
            </button>
            <Button size="sm" disabled={saving}>{t("platformAdmin.subscriptionSave", "Save subscription")}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={paying !== null}
        title={t("platformAdmin.subscriptionMarkPaidTitle", "Mark this subscription as paid?")}
        warning={t("platformAdmin.subscriptionMarkPaidWarning", "This records today's date as the payment date and sets the status to active.")}
        confirmLabel={t("platformAdmin.subscriptionMarkPaid", "Mark as paid")}
        tone="primary"
        busy={saving}
        onConfirm={() => void markPaid()}
        onClose={() => setPaying(null)}
      />
    </Panel>
  );
}
