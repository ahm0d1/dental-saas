"use client";

import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FormErrorAlert } from "@/components/common/FormErrorAlert";
import { SearchableCombobox } from "@/components/common/SearchableCombobox";
import { patientTreatmentsApi, treatmentTemplatesApi } from "@/features/treatments/api/treatmentsApi";
import { invalidateAfterTreatmentChange } from "@/features/treatments/utils/invalidateAfterTreatmentChange";
import { pickLocalizedTreatmentName } from "@/features/treatments/utils/localizedTreatmentName";
import { serviceCatalogListParams } from "@/features/treatments/utils/serviceCatalogQuery";
import { useLocale, usePermissions, useRole } from "@/hooks";
import { ApiError } from "@/lib/api";
import { queryKeys } from "@/lib/query/queryKeys";
import { canCreatePatientTreatment, requiresAppointmentToAddTreatment } from "@/lib/treatmentUiRbac";
import { parseWholeUnitAmount, toWholeUnitAmount, wholeUnitMoneyInputProps } from "@/lib/wholeUnitMoneyInput";
import type { TreatmentTemplate } from "@/types";

export interface WholeMouthServicePickerProps {
  patientId: string;
  appointmentId?: string | null;
  onCreated?: () => void | Promise<void>;
  /** Nested inside WholeMouthTreatmentsPanel — no duplicate card chrome */
  embedded?: boolean;
}

function isWholeMouthTreatmentService(service: TreatmentTemplate): boolean {
  return service.category !== "visit" && service.scope === "full_mouth";
}

export const WholeMouthServicePicker: React.FC<WholeMouthServicePickerProps> = ({
  patientId,
  appointmentId,
  onCreated,
  embedded = false,
}) => {
  const { t, locale, formatCurrency } = useLocale();
  const { role } = useRole();
  const { canChangePrice: canEditPrice } = usePermissions();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<TreatmentTemplate | null>(null);
  const [price, setPrice] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const needsAppointment = requiresAppointmentToAddTreatment(role);
  const blocked = needsAppointment && !appointmentId;

  const listQuery = useQuery({
    queryKey: queryKeys.services.list("clinical", "full-mouth"),
    queryFn: async () =>
      (await treatmentTemplatesApi.listActive(serviceCatalogListParams("clinical"))).filter(
        isWholeMouthTreatmentService
      ),
  });

  const services = listQuery.data ?? [];

  const serviceLabel = (service: TreatmentTemplate) =>
    `${pickLocalizedTreatmentName(service, locale)} (${formatCurrency(service.default_price)})`;

  const handlePick = (serviceId: string) => {
    const service = services.find((item) => item.id === serviceId);
    if (!service || blocked || creating) return;
    setPending(service);
    setPrice(String(toWholeUnitAmount(Number(service.default_price))));
    setError(null);
    setFieldErrors({});
  };

  const addService = async () => {
    if (!pending || blocked || creating) return;
    setCreating(true);
    setError(null);
    setFieldErrors({});
    try {
      const created = await patientTreatmentsApi.createPatientTreatment(patientId, {
        treatment_template_id: pending.id,
        agreed_price: parseWholeUnitAmount(price),
        ...(appointmentId ? { appointment_id: appointmentId } : {}),
      });
      await invalidateAfterTreatmentChange(queryClient, { patientId, treatmentId: created.id });
      setPending(null);
      setPrice("");
      await onCreated?.();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.errors) setFieldErrors(err.errors);
      } else {
        setError(t("patientProfile.createFailed", "Failed to create treatment"));
      }
    } finally {
      setCreating(false);
    }
  };

  if (!canCreatePatientTreatment(role)) return null;

  return (
    <div
      className={
        embedded
          ? "rounded-lg border border-brand-200 bg-brand-50/40 p-3 dark:border-brand-900 dark:bg-brand-950/20"
          : "rounded-xl border border-gray-200 bg-white p-3 shadow-theme-xs dark:border-gray-800 dark:bg-gray-900"
      }
      data-testid="whole-mouth-service-panel"
    >
      {!embedded && (
        <h5 className="text-xs font-semibold uppercase tracking-wide text-gray-500">
          {t("odontogram.addWholeMouthService", "+ Whole-mouth service")}
        </h5>
      )}
      {embedded && (
        <h5 className="text-xs font-semibold uppercase tracking-wide text-brand-700 dark:text-brand-200">
          {t("odontogram.addWholeMouthServiceShort", "Add a service")}
        </h5>
      )}
      {blocked && (
        <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
          {t("odontogram.addTreatmentNeedsAppointment", "Open this from an appointment to add a treatment")}
        </p>
      )}
      {listQuery.isSuccess && services.length === 0 ? (
        <p className="mt-2 text-xs text-gray-500 dark:text-gray-400" data-testid="whole-mouth-empty">
          {t(
            "odontogram.wholeMouthServicesEmpty",
            "No whole-mouth services yet. Add them from the Services page and set Applies to: Whole mouth."
          )}
        </p>
      ) : (
        <div className="mt-2 space-y-2">
          <SearchableCombobox<TreatmentTemplate>
            value={pending?.id ?? ""}
            onChange={(id) => handlePick(id)}
            options={services}
            getOptionValue={(service) => service.id}
            getOptionLabel={serviceLabel}
            getOptionSearchText={(service) => `${service.name_ar} ${service.name_en || ""}`}
            isLoading={listQuery.isLoading}
            disabled={blocked || creating}
            clearable={false}
            resetQueryOnSelect
            ariaLabel={t("services.selectService", "Select a service")}
            placeholder={t("odontogram.pickServiceToAdd", "Choose a service to add…")}
            emptyMessage={t("services.noServicesFound", "No services found")}
            emptySearchHint={t("common.tryDifferentSearch", "Try a different search term")}
          />
          {pending && (
            <div
              className="rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-2 dark:border-gray-700 dark:bg-gray-800/50"
              data-testid="whole-mouth-confirm"
            >
              <p className="text-xs font-semibold text-gray-900 dark:text-white">
                {pickLocalizedTreatmentName(pending, locale)}
              </p>
              <p className="mt-0.5 text-[11px] text-gray-500">{t("treatments.wholeMouth", "Whole mouth")}</p>
              <label className="mt-2 block">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">
                  {t("treatments.price", "Price")}
                </span>
                {canEditPrice ? (
                  <input
                    {...wholeUnitMoneyInputProps}
                    dir="ltr"
                    disabled={creating}
                    value={price}
                    onChange={(event) => setPrice(event.target.value.replace(/[^\d]/g, ""))}
                    aria-label={t("treatments.price", "Price")}
                    className="mt-1 h-8 w-full rounded-md border border-gray-200 bg-white px-2 text-end font-mono text-xs dark:border-gray-700 dark:bg-gray-900"
                  />
                ) : (
                  <p className="mt-1 font-mono text-xs font-semibold text-gray-800 dark:text-gray-100">
                    {formatCurrency(Number(pending.default_price))}
                  </p>
                )}
              </label>
              <button
                type="button"
                data-testid="whole-mouth-add"
                disabled={blocked || creating}
                onClick={() => void addService()}
                className="mt-2 inline-flex w-full items-center justify-center rounded-lg bg-brand-500 px-3 py-2 text-xs font-semibold text-white hover:bg-brand-600 disabled:opacity-50"
              >
                {creating ? t("common.saving", "Saving...") : t("odontogram.addWholeMouth", "Add")}
              </button>
            </div>
          )}
        </div>
      )}
      <FormErrorAlert message={error} errors={fieldErrors} />
    </div>
  );
};
