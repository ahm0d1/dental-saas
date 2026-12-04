import {
  AppointmentStatus,
  Gender,
  InventoryTransactionType,
  InvoiceStatus,
  PaymentMethod,
  TenantStatus,
  ToothCondition,
  ToothTreatmentStatus,
  UserRole,
} from "@/types";
import { Locale } from "./formatters";

type EnumType =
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
  | "toothTreatmentStatus";

/**
 * Get translated string for any backend enum value.
 */
export function getEnumLabel(
  type: EnumType,
  value: string | undefined | null,
  locale: Locale = "en"
): string {
  if (!value) return "";

  const enumMaps: Record<Locale, Record<EnumType, Record<string, string>>> = {
    en: {
      role: {
        owner: "Clinic Owner",
        doctor: "Doctor",
        receptionist: "Receptionist",
      },
      appointmentType: {
        consultation: "Consultation",
        treatment_visit: "Treatment",
        follow_up: "Follow-up",
        emergency: "Emergency",
        examination: "Examination",
      },
      appointmentStatus: {
        pending_confirmation: "Pending confirmation",
        scheduled: "Scheduled",
        checked_in: "Checked In",
        in_progress: "In Progress",
        completed: "Completed",
        cancelled: "Cancelled",
        expired: "Expired",
        no_show: "No Show",
      },
      invoiceStatus: {
        unpaid: "Unpaid",
        partial: "Partially Paid",
        paid: "Fully Paid",
        cancelled: "Cancelled",
        refunded: "Refunded",
      },
      refundReason: {
        treatment_cancelled_by_patient: "Treatment cancelled by patient",
        treatment_cancelled_by_clinic: "Treatment cancelled by clinic/doctor",
        patient_dissatisfied: "Patient dissatisfied with the service",
        duplicate_payment: "Duplicate payment",
        incorrect_payment: "Incorrect payment / data entry error",
        other: "Other",
      },
      paymentMethod: {
        cash: "Cash",
        card: "Card",
        instapay: "InstaPay",
        wallet: "Mobile wallet",
        transfer: "Bank transfer",
        other: "Other",
      },
      tenantStatus: { active: "Active", inactive: "Inactive" },
      gender: { male: "Male", female: "Female" },
      inventoryTransactionType: { in: "Stock In", out: "Stock Out" },
      toothCondition: {
        healthy: "Healthy",
        decayed: "Decayed",
        filled: "Filled",
        missing: "Missing",
        crown: "Crown",
        root_canal: "Root Canal",
        needs_extraction: "Needs Extraction",
        impacted: "Impacted",
      },
      toothTreatmentStatus: {
        failed: "Failed",
        planned: "Planned",
        in_progress: "In Progress",
        completed: "Completed",
        default: "None",
      },
    },
    ar: {
      role: {
        owner: "مالك العيادة",
        doctor: "طبيب",
        receptionist: "موظف استقبال",
      },
      appointmentType: {
        consultation: "استشارة",
        treatment_visit: "علاج",
        follow_up: "متابعة",
        emergency: "طوارئ",
        examination: "كشف",
      },
      appointmentStatus: {
        pending_confirmation: "بانتظار التأكيد",
        scheduled: "مجدول",
        checked_in: "تم تسجيل الحضور",
        in_progress: "قيد الزيارة",
        completed: "مكتمل",
        cancelled: "ملغى",
        expired: "منتهي",
        no_show: "لم يحضر",
      },
      invoiceStatus: {
        unpaid: "غير مدفوع",
        partial: "مدفوع جزئياً",
        paid: "مدفوع بالكامل",
        cancelled: "ملغى",
        refunded: "مستردة",
      },
      refundReason: {
        treatment_cancelled_by_patient: "إلغاء العلاج من المريض",
        treatment_cancelled_by_clinic: "إلغاء العلاج من العيادة / الطبيب",
        patient_dissatisfied: "عدم رضا المريض عن الخدمة",
        duplicate_payment: "دفعة مكررة",
        incorrect_payment: "دفعة خاطئة / خطأ في إدخال البيانات",
        other: "أخرى",
      },
      paymentMethod: {
        cash: "نقداً",
        card: "بطاقة بنكية",
        instapay: "إنستاباي",
        wallet: "محفظة إلكترونية",
        transfer: "تحويل بنكي",
        other: "أخرى",
      },
      tenantStatus: { active: "نشط", inactive: "موقوف" },
      gender: { male: "ذكر", female: "أنثى" },
      inventoryTransactionType: { in: "إدخال مخزون", out: "صرف مخزون" },
      toothCondition: {
        healthy: "سليم",
        decayed: "تسوس",
        filled: "حشوة",
        missing: "مفقود",
        crown: "تاج / تلبيسة",
        root_canal: "علاج عصب",
        needs_extraction: "يحتاج قلع",
        impacted: "طامر",
      },
      toothTreatmentStatus: {
        failed: "فشل",
        planned: "مخطط",
        in_progress: "قيد التنفيذ",
        completed: "مكتمل",
        default: "لا يوجد",
      },
    },
  };

  return enumMaps[locale]?.[type]?.[value] ?? value;
}

/**
 * Returns options array for Select input components.
 */
export function getEnumOptions<T extends string>(
  type: EnumType,
  values: readonly T[],
  locale: Locale = "en"
): Array<{ value: T; label: string }> {
  return values.map((val) => ({
    value: val,
    label: getEnumLabel(type, val, locale),
  }));
}
