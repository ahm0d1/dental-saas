"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FormField } from "@/components/common/FormField";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import { SearchableCombobox } from "@/components/common/SearchableCombobox";
import { FormPanel, FormPanelActions } from "@/components/ui/form-panel";
import { useLocale, useToast } from "@/hooks";
import { ApiError } from "@/lib/api";
import { queryKeys } from "@/lib/query/queryKeys";
import type { TreatmentTemplate } from "@/types";
import { TreatmentTemplatePayload, treatmentTemplatesApi } from "@/features/treatments/api/treatmentsApi";
import { pickLocalizedTreatmentName } from "@/features/treatments/utils/localizedTreatmentName";
import { serviceCatalogListParams, type ServiceCatalogKind } from "@/features/treatments/utils/serviceCatalogQuery";
import {
  TEMPLATE_DURATION_MAX,
  TEMPLATE_DURATION_MIN,
  validateTemplateDurationMinutes,
} from "@/features/treatments/utils/treatmentFormUtils";
import { parseWholeUnitAmount, toWholeUnitAmount, wholeUnitMoneyInputProps } from "@/lib/wholeUnitMoneyInput";

interface ServiceSelectProps {
  kind: ServiceCatalogKind;
  value: string;
  onChange: (serviceId: string, service: TreatmentTemplate | null) => void;
  required?: boolean;
  error?: string | string[];
  enableQuickAdd?: boolean;
  /** Render the quick-add button in the label row instead of below the field. */
  quickAddInLabel?: boolean;
  disabled?: boolean;
  /**
   * Pre-select the clinic's booking default service while the value is empty (new bookings only).
   * Stops after the user clears the field, until this turns false again (e.g. the form closes).
   */
  autoSelectDefault?: boolean;
}

export const ServiceSelect: React.FC<ServiceSelectProps> = ({
  kind,
  value,
  onChange,
  required = false,
  error,
  enableQuickAdd = false,
  quickAddInLabel = false,
  disabled = false,
  autoSelectDefault = false,
}) => {
  const { t, locale, formatCurrency } = useLocale();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [isSavingQuickAdd, setIsSavingQuickAdd] = useState(false);
  const [quickErrors, setQuickErrors] = useState<Record<string, string[]>>({});
  const [quickGeneral, setQuickGeneral] = useState<string | null>(null);
  const [quickDraft, setQuickDraft] = useState({
    name_en: "",
    name_ar: "",
    default_price: 0,
    estimated_duration_minutes: 30,
  });

  const listQuery = useQuery({
    queryKey: queryKeys.services.list(kind, ""),
    queryFn: () => treatmentTemplatesApi.listActive(serviceCatalogListParams(kind)),
  });

  const services = listQuery.data ?? [];
  const defaultService = autoSelectDefault ? services.find((service) => service.is_booking_default) : undefined;
  const userClearedRef = useRef(false);

  useEffect(() => {
    if (!autoSelectDefault) {
      userClearedRef.current = false;
      return;
    }
    if (value === "" && defaultService && !userClearedRef.current) {
      onChange(defaultService.id, defaultService);
    }
    // onChange is a new function on every parent render; the select only reacts to value and default changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSelectDefault, value, defaultService]);

  const groupedLabel = useMemo(
    () => (kind === "visit" ? t("appointments.visitService", "Visit service") : t("patientProfile.service", "Service")),
    [kind, t]
  );

  const serviceLabel = (service: TreatmentTemplate) =>
    `${pickLocalizedTreatmentName(service, locale)} (${formatCurrency(service.default_price)})`;

  const invalidateServices = async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.services.all });
  };

  const submitQuickAdd = async () => {
    if (isSavingQuickAdd) return;
    setQuickErrors({});
    setQuickGeneral(null);
    if (!quickDraft.name_en.trim()) {
      setQuickGeneral(t("treatments.nameEnRequired", "English name is required"));
      return;
    }
    const durationError = validateTemplateDurationMinutes(quickDraft.estimated_duration_minutes);
    if (durationError === "range") {
      setQuickGeneral(
        t("treatments.durationRange", "Duration must be between {min} and {max} minutes")
          .replace("{min}", String(TEMPLATE_DURATION_MIN))
          .replace("{max}", String(TEMPLATE_DURATION_MAX))
      );
      return;
    }

    setIsSavingQuickAdd(true);
    const payload: TreatmentTemplatePayload =
      kind === "visit"
        ? {
            name_ar: quickDraft.name_ar.trim() || quickDraft.name_en.trim(),
            name_en: quickDraft.name_en.trim(),
            category: "visit",
            default_price: toWholeUnitAmount(quickDraft.default_price),
            estimated_duration_minutes: quickDraft.estimated_duration_minutes,
            is_active: true,
          }
        : {
            name_ar: quickDraft.name_ar.trim() || quickDraft.name_en.trim(),
            name_en: quickDraft.name_en.trim(),
            category: "medical",
            default_price: toWholeUnitAmount(quickDraft.default_price),
            estimated_duration_minutes: quickDraft.estimated_duration_minutes,
            is_active: true,
          };

    try {
      const created = await treatmentTemplatesApi.createTemplate(payload);
      await invalidateServices();
      onChange(created.id, created);
      setShowQuickAdd(false);
      setQuickDraft({ name_en: "", name_ar: "", default_price: 0, estimated_duration_minutes: 30 });
      toast.success(t("services.quickAddSuccess", "Service created"));
    } catch (err) {
      if (err instanceof ApiError) {
        setQuickGeneral(err.message);
        if (err.errors) setQuickErrors(err.errors);
      } else {
        setQuickGeneral(t("treatments.saveFailed", "Failed to save service"));
      }
    } finally {
      setIsSavingQuickAdd(false);
    }
  };

  const quickAddButton = enableQuickAdd ? (
    <button
      type="button"
      onClick={() => setShowQuickAdd(true)}
      disabled={disabled}
      className="text-xs font-medium text-brand-600 hover:underline disabled:cursor-not-allowed disabled:opacity-50 dark:text-brand-400"
    >
      {t("services.quickAdd", "Quick add service")}
    </button>
  ) : null;

  return (
    <div className="space-y-2">
      <FormField
        label={groupedLabel}
        required={required}
        error={error}
        labelAction={quickAddInLabel ? quickAddButton : undefined}
      >
        <SearchableCombobox<TreatmentTemplate>
          value={value}
          onChange={(id, service) => {
            if (id === "") userClearedRef.current = true;
            onChange(id, service);
          }}
          options={services}
          getOptionValue={(service) => service.id}
          getOptionLabel={serviceLabel}
          getOptionSearchText={(service) =>
            `${service.name_ar} ${service.name_en || ""} ${service.category}`.toLowerCase()
          }
          isLoading={listQuery.isLoading}
          disabled={disabled}
          required={required}
          ariaLabel={t("services.selectService", "Select a service")}
          placeholder={t("services.searchPlaceholder", "Search services...")}
          emptyMessage={t("services.noServicesFound", "No services found")}
          emptySearchHint={t("common.tryDifferentSearch", "Try a different search term")}
        />
      </FormField>

      {enableQuickAdd && (
        <>
          {!quickAddInLabel && quickAddButton}
          <FormPanel
            isOpen={showQuickAdd}
            onClose={() => {
              if (!isSavingQuickAdd) setShowQuickAdd(false);
            }}
            busy={isSavingQuickAdd}
            width={440}
            title={t("services.quickAdd", "Quick add service")}
            description={t(
              "services.quickAddDescription",
              "Create the service here. This form stays open with what you already entered."
            )}
            footer={
              <FormPanelActions>
                <button
                  type="button"
                  onClick={() => setShowQuickAdd(false)}
                  disabled={isSavingQuickAdd}
                  className="rounded-lg bg-gray-100 px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-200 disabled:opacity-50 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
                >
                  {t("common.cancel", "Cancel")}
                </button>
                <button
                  type="button"
                  onClick={() => void submitQuickAdd()}
                  disabled={isSavingQuickAdd}
                  className="rounded-lg bg-brand-500 px-5 py-2 text-sm font-medium text-white shadow-theme-xs transition-colors hover:bg-brand-600 disabled:opacity-50"
                >
                  {t("common.save", "Save")}
                </button>
              </FormPanelActions>
            }
          >
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                event.stopPropagation();
                void submitQuickAdd();
              }}
            >
              <FormErrorAlert message={quickGeneral} errors={quickErrors} />
              <FormField label={t("treatments.nameEn", "English Name")} required error={quickErrors.name_en}>
                <input
                  value={quickDraft.name_en}
                  onChange={(e) => setQuickDraft({ ...quickDraft, name_en: e.target.value })}
                  className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 focus:border-brand-500 focus:outline-hidden dark:border-gray-800 dark:bg-gray-900 dark:text-white"
                />
              </FormField>
              <FormField label={t("treatments.nameAr", "Arabic Name")} error={quickErrors.name_ar}>
                <input
                  value={quickDraft.name_ar}
                  dir="rtl"
                  onChange={(e) => setQuickDraft({ ...quickDraft, name_ar: e.target.value })}
                  className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 focus:border-brand-500 focus:outline-hidden dark:border-gray-800 dark:bg-gray-900 dark:text-white"
                />
              </FormField>
              <FormField label={t("treatments.defaultPrice", "Default Price")} error={quickErrors.default_price}>
                <input
                  {...wholeUnitMoneyInputProps}
                  value={quickDraft.default_price}
                  onChange={(e) => setQuickDraft({ ...quickDraft, default_price: parseWholeUnitAmount(e.target.value) })}
                  className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 focus:border-brand-500 focus:outline-hidden dark:border-gray-800 dark:bg-gray-900 dark:text-white"
                />
              </FormField>
              <FormField
                label={t("treatments.duration", "Estimated Duration (minutes)")}
                error={quickErrors.estimated_duration_minutes}
              >
                <input
                  type="number"
                  min={TEMPLATE_DURATION_MIN}
                  max={TEMPLATE_DURATION_MAX}
                  value={quickDraft.estimated_duration_minutes}
                  onChange={(e) =>
                    setQuickDraft({ ...quickDraft, estimated_duration_minutes: Number(e.target.value) })
                  }
                  className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-800 focus:border-brand-500 focus:outline-hidden dark:border-gray-800 dark:bg-gray-900 dark:text-white"
                />
              </FormField>
            </form>
          </FormPanel>
        </>
      )}
    </div>
  );
};
