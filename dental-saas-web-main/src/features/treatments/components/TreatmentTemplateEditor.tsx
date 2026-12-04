"use client";

import React, { useEffect, useState } from "react";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import { DurationChips } from "@/features/appointments/components/DurationChips";
import { DollarLineIcon, ListIcon } from "@/icons";
import { useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { TreatmentCategory, TreatmentTemplate } from "@/types";
import { TreatmentTemplatePayload, treatmentTemplatesApi } from "@/features/treatments/api/treatmentsApi";
import {
  TEMPLATE_DURATION_MAX,
  TEMPLATE_DURATION_MIN,
  validateTemplateDurationMinutes,
} from "@/features/treatments/utils/treatmentFormUtils";
import { parseWholeUnitAmount, toWholeUnitAmount, wholeUnitMoneyInputProps } from "@/lib/wholeUnitMoneyInput";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { SelectMenu } from "@/components/form/SelectMenu";

const treatmentCategories: TreatmentCategory[] = [
  "medical",
  "preventive",
  "cosmetic",
  "orthodontic",
  "surgical",
  "other",
];

export type ServiceEditorKind = "visit" | "treatment";

export function emptyTreatmentTemplate(): TreatmentTemplatePayload {
  return {
    name_ar: "",
    name_en: "",
    category: "medical",
    scope: "tooth",
    description: "",
    default_price: 0,
    estimated_duration_minutes: 30,
    is_active: true,
  };
}

interface TreatmentTemplateEditorProps {
  template: TreatmentTemplate | null;
  onCancel: () => void;
  onSaved: () => void;
  resetKey?: string | number | boolean;
  /** Page breadcrumb / title block shown beside the action buttons. */
  header?: React.ReactNode;
}

export const TreatmentTemplateEditor: React.FC<TreatmentTemplateEditorProps> = ({
  template,
  onCancel,
  onSaved,
  resetKey,
  header,
}) => {
  const { t, locale } = useLocale();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const { toast } = useToast();
  const [serviceKind, setServiceKind] = useState<ServiceEditorKind>("treatment");
  const [form, setForm] = useState<TreatmentTemplatePayload>(emptyTreatmentTemplate());
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  useEffect(() => {
    if (!template) {
      setServiceKind("treatment");
      setForm(emptyTreatmentTemplate());
      return;
    }
    const kind: ServiceEditorKind = template.category === "visit" ? "visit" : "treatment";
    setServiceKind(kind);
    setForm({
      name_ar: template.name_ar,
      name_en: template.name_en || "",
      category: template.category === "visit" ? "visit" : template.category,
      scope: template.scope === "full_mouth" ? "full_mouth" : "tooth",
      description: template.description || "",
      default_price: template.default_price,
      estimated_duration_minutes: template.estimated_duration_minutes,
      is_active: template.is_active,
    });
  }, [template, resetKey]);

  const save = async () => {
    setGeneralError(null);
    setFieldErrors({});
    if (!form.name_ar.trim()) {
      toast.error(t("treatments.nameArRequired", "Arabic name is required"));
      return;
    }
    if (!form.name_en?.trim()) {
      toast.error(t("treatments.nameEnRequired", "English name is required"));
      return;
    }
    const durationError = validateTemplateDurationMinutes(form.estimated_duration_minutes);
    if (durationError === "range") {
      toast.error(
        t("treatments.durationRange", "Duration must be between {min} and {max} minutes")
          .replace("{min}", String(TEMPLATE_DURATION_MIN))
          .replace("{max}", String(TEMPLATE_DURATION_MAX))
      );
      return;
    }

    const payload: TreatmentTemplatePayload = {
      ...form,
      category: serviceKind === "visit" ? "visit" : form.category,
      default_price: toWholeUnitAmount(form.default_price),
    };
    if (serviceKind === "visit") {
      delete payload.scope;
    } else {
      payload.scope = form.scope === "full_mouth" ? "full_mouth" : "tooth";
    }

    const draftSnapshot = { ...form };
    const kindSnapshot = serviceKind;

    try {
      if (template) await treatmentTemplatesApi.updateTemplate(template.id, payload);
      else await treatmentTemplatesApi.createTemplate(payload);
      toast.success(t("common.saved", "Saved successfully"));
      onSaved();
    } catch (err) {
      setForm(draftSnapshot);
      setServiceKind(kindSnapshot);
      if (err instanceof ApiError) {
        setGeneralError(err.message);
        if (err.errors) setFieldErrors(err.errors);
      } else {
        setGeneralError(t("treatments.saveFailed", "Failed to save service"));
      }
    }
  };

  const destroy = async () => {
    if (!template) return;
    const ok = await confirm({
      title: t("services.deleteConfirm", "Delete this service? This can't be undone."),
      confirmLabel: t("common.delete", "Delete"),
    });
    if (!ok) return;
    setGeneralError(null);
    setFieldErrors({});
    try {
      await treatmentTemplatesApi.deleteTemplate(template.id);
      toast.success(t("services.deleted", "Service deleted"));
      onSaved();
    } catch (err) {
      if (err instanceof ApiError) {
        setGeneralError(err.message);
        if (err.errors) setFieldErrors(err.errors);
      } else {
        setGeneralError(t("services.deleteFailed", "Failed to delete service"));
      }
    }
  };

  const fieldClass =
    "h-11 w-full rounded-[10px] border border-gray-200 bg-gray-50 px-3 text-sm text-gray-800 focus:border-brand-500 focus:bg-white focus:outline-hidden dark:border-gray-800 dark:bg-gray-900 dark:text-white dark:focus:bg-gray-900";
  const cardClass =
    "rounded-2xl border border-gray-200 bg-white p-5 shadow-theme-xs dark:border-gray-800 dark:bg-gray-900";
  const cardTitleClass = "flex items-center gap-2 text-base font-semibold text-gray-800 dark:text-white";
  const segmentClass = (selected: boolean) =>
    `rounded-lg px-2 text-sm font-medium transition-colors ${
      selected
        ? "bg-brand-500 text-white shadow-theme-xs"
        : "text-gray-600 hover:bg-white dark:text-gray-300 dark:hover:bg-gray-800"
    }`;
  const segmentGroupClass =
    "grid min-h-11 grid-cols-2 gap-1 rounded-[10px] border border-gray-200 bg-gray-50 p-1 dark:border-gray-800 dark:bg-gray-900";

  return (
    <div className="space-y-5">
      {confirmDialog}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">{header}</div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="h-11 px-5 text-sm font-medium text-gray-700 bg-white border border-gray-200 rounded-full hover:bg-gray-50 dark:bg-gray-900 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800 transition-colors"
          >
            {t("common.cancel", "Cancel")}
          </button>
          {template && (
            <button
              type="button"
              onClick={() => void destroy()}
              className="h-11 px-5 text-sm font-medium text-red-700 bg-white border border-red-200 rounded-full hover:bg-red-50 dark:bg-gray-900 dark:border-red-900/60 dark:text-red-300 dark:hover:bg-red-950/40 transition-colors"
            >
              {t("common.delete", "Delete")}
            </button>
          )}
          <button
            type="button"
            onClick={() => void save()}
            className="h-11 px-6 text-sm font-medium text-white bg-brand-500 rounded-full hover:bg-brand-600 shadow-theme-xs transition-colors"
          >
            {t("common.save", "Save")}
          </button>
        </div>
      </div>

      <FormErrorAlert message={generalError} errors={fieldErrors} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,62fr)_minmax(0,38fr)] lg:items-start">
        <section className={cardClass}>
          <h2 className={`${cardTitleClass} mb-5`}>
            <ListIcon className="size-5 text-brand-500 dark:text-brand-400" />
            {t("services.detailsTitle", "Service details")}
          </h2>
          <div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
            <FormField label={t("services.serviceKind", "Service type")} required className="sm:col-span-2">
              <div role="radiogroup" aria-label={t("services.serviceKind", "Service type")} className={segmentGroupClass}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={serviceKind === "visit"}
                  onClick={() => {
                    setServiceKind("visit");
                    setForm((current) => ({ ...current, category: "visit" }));
                  }}
                  className={segmentClass(serviceKind === "visit")}
                >
                  {t("services.kindVisit", "Visit service (exam, follow-up)")}
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={serviceKind === "treatment"}
                  onClick={() => {
                    setServiceKind("treatment");
                    setForm((current) => ({
                      ...current,
                      category: current.category === "visit" ? "medical" : current.category,
                    }));
                  }}
                  className={segmentClass(serviceKind === "treatment")}
                >
                  {t("services.kindTreatment", "Treatment service")}
                </button>
              </div>
            </FormField>

            <FormField label={t("treatments.nameAr", "Arabic Name")} required error={fieldErrors.name_ar}>
              <input
                required
                value={form.name_ar}
                onChange={(event) => setForm({ ...form, name_ar: event.target.value })}
                className={fieldClass}
                dir="rtl"
              />
            </FormField>
            <FormField label={t("treatments.nameEn", "English Name")} required error={fieldErrors.name_en}>
              <input
                required
                value={form.name_en || ""}
                onChange={(event) => setForm({ ...form, name_en: event.target.value })}
                className={fieldClass}
                dir="ltr"
              />
            </FormField>

            {serviceKind === "treatment" && (
              <>
                <FormField label={t("treatments.category", "Category")} required>
                  <SelectMenu
                    aria-label={t("treatments.category", "Category")}
                    value={form.category === "visit" ? "medical" : form.category}
                    onChange={(next) => setForm({ ...form, category: next as TreatmentCategory })}
                    options={treatmentCategories.map((category) => ({
                      value: category,
                      label: t(`treatments.categories.${category}`, category),
                    }))}
                  />
                </FormField>
                <FormField label={t("services.appliesTo", "Applies to")}>
                  <div role="radiogroup" aria-label={t("services.appliesTo", "Applies to")} className={segmentGroupClass}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={form.scope !== "full_mouth"}
                      onClick={() => setForm((current) => ({ ...current, scope: "tooth" }))}
                      className={segmentClass(form.scope !== "full_mouth")}
                    >
                      {t("services.appliesToTooth", "A specific tooth")}
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={form.scope === "full_mouth"}
                      onClick={() => setForm((current) => ({ ...current, scope: "full_mouth" }))}
                      className={segmentClass(form.scope === "full_mouth")}
                    >
                      {t("services.appliesToWholeMouth", "Whole mouth")}
                    </button>
                  </div>
                </FormField>
              </>
            )}

            <FormField label={t("common.description", "Description")} className="sm:col-span-2">
              <textarea
                value={form.description || ""}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
                className="min-h-24 w-full rounded-[10px] border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-800 focus:border-brand-500 focus:bg-white focus:outline-hidden dark:border-gray-800 dark:bg-gray-900 dark:text-white dark:focus:bg-gray-900"
                dir={locale === "ar" ? "rtl" : "ltr"}
              />
            </FormField>
          </div>
        </section>

        <div className="space-y-5">
          <section className={cardClass}>
            <h2 className={`${cardTitleClass} mb-4`}>
              <DollarLineIcon className="size-5 text-brand-500 dark:text-brand-400" />
              {t("services.priceDurationTitle", "Price & duration")}
            </h2>
            <div className="space-y-4">
              <FormField label={t("treatments.defaultPrice", "Default Price")} required>
                <input
                  {...wholeUnitMoneyInputProps}
                  value={form.default_price}
                  onChange={(event) => setForm({ ...form, default_price: parseWholeUnitAmount(event.target.value) })}
                  className={`${fieldClass} font-mono`}
                />
              </FormField>
              <FormField label={t("treatments.duration", "Estimated Duration (minutes)")} required>
                <DurationChips
                  value={form.estimated_duration_minutes}
                  onChange={(minutes) => setForm((current) => ({ ...current, estimated_duration_minutes: minutes }))}
                  max={TEMPLATE_DURATION_MAX}
                />
              </FormField>
            </div>
          </section>

          <section className={cardClass}>
            <h2 className={`${cardTitleClass} mb-4`}>{t("common.status", "Status")}</h2>
            <label className="flex cursor-pointer items-center gap-3 text-sm text-gray-700 dark:text-gray-300">
              <input
                type="checkbox"
                role="switch"
                checked={!!form.is_active}
                onChange={(event) => setForm({ ...form, is_active: event.target.checked })}
                className="peer sr-only"
              />
              <span
                aria-hidden
                className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full bg-gray-200 transition-colors peer-checked:bg-brand-500 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500/40 dark:bg-gray-700 after:absolute after:start-0.5 after:size-4 after:rounded-full after:bg-white after:shadow-theme-xs after:transition-transform ltr:peer-checked:after:translate-x-4 rtl:peer-checked:after:-translate-x-4"
              />
              {t("common.active", "Active")}
            </label>
          </section>
        </div>
      </div>
    </div>
  );
};
