"use client";

import { useLocale } from "@/context/LocaleContext";
import { getEnumLabel, getEnumOptions } from "@/lib/i18n";

/**
 * Hook to translate domain enums according to current locale.
 */
export function useEnumLabels() {
  const { locale } = useLocale();

  return {
    getLabel: (
      type:
        | "role"
        | "appointmentType"
        | "appointmentStatus"
        | "invoiceStatus"
        | "refundReason"
        | "paymentMethod"
        | "tenantStatus"
        | "gender"
        | "inventoryTransactionType"
        | "toothCondition"
        | "toothTreatmentStatus",
      value: string | undefined | null
    ) => getEnumLabel(type, value, locale),

    getOptions: <T extends string>(
      type:
        | "role"
        | "appointmentType"
        | "appointmentStatus"
        | "invoiceStatus"
        | "refundReason"
        | "paymentMethod"
        | "tenantStatus"
        | "gender"
        | "inventoryTransactionType"
        | "toothCondition"
        | "toothTreatmentStatus",
      values: readonly T[]
    ) => getEnumOptions(type, values, locale),
  };
}
