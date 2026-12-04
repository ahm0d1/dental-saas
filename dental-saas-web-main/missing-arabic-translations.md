# Missing Arabic Translations Audit Report
**Project:** Dental Clinic SaaS Frontend (`dental-saas-web`)  
**Audit Date:** October 2026  
**Status:** Implementation in Progress (Categories 1–10 Completed)  
**Scope:** Complete review of all user-facing text, error/validation messages, notifications, alerts/toasts, modal dialogs, buttons, labels, placeholders, tooltips, empty states, and status badges across the frontend application.

---

## Table of Contents
1. [Executive Summary](#executive-summary)
2. [Category 1: Missing Translation Keys in Dictionaries (`ar.ts`) - ✅ COMPLETED](#category-1-missing-translation-keys-in-dictionaries-arts---completed)
3. [Category 2: Appointments & Calendar Module - ✅ COMPLETED](#category-2-appointments--calendar-module---completed)
4. [Category 3: Patient Management & Records - ✅ COMPLETED](#category-3-patient-management--records---completed)
5. [Category 4: Clinical Treatments & Odontogram - ✅ COMPLETED](#category-4-clinical-treatments--odontogram---completed)
6. [Category 5: Inventory Management Module - ✅ COMPLETED](#category-5-inventory-management-module---completed)
7. [Category 6: Dashboard & Analytics Module - ✅ COMPLETED](#category-6-dashboard--analytics-module---completed)
8. [Category 7: Reports & Audit Logs Module - ✅ COMPLETED](#category-7-reports--audit-logs-module---completed)
9. [Category 8: Staff & Profile Management - ✅ COMPLETED](#category-8-staff--profile-management---completed)
10. [Category 9: Layout, Navigation & Shared UI Components - ✅ COMPLETED](#category-9-layout-navigation--shared-ui-components---completed)
11. [Category 10: Error & Fallback Pages (404) - ✅ COMPLETED](#category-10-error--fallback-pages-404---completed)
12. [Category 11: Platform Super Admin Subsystem (`/admin/*`)](#category-11-platform-super-admin-subsystem-admin)
13. [Category 12: Starter Template Legacy Components (Catalog/Demos)](#category-12-starter-template-legacy-components-catalogdemos)
14. [Actionable Implementation Guide](#actionable-implementation-guide)

---

## Executive Summary

The frontend application uses a custom localization architecture based on `LocaleContext` and dictionary files (`en.ts` and `ar.ts`). While the core clinic management pages utilize the `t(...)` translation helper, our comprehensive AST and runtime audit identified **several distinct categories of untranslated English text in Arabic mode**:

1. **Orphaned Translation Keys (26 instances):** Code components call `t("key", "English Fallback")`, but the key does not exist in `ar.ts` (nor in `en.ts`). In Arabic mode, the helper defaults to the English fallback string.
2. **Hardcoded UI Attributes & Labels (38 instances):** `placeholder`, `aria-label`, `title`, button labels, and table headers hardcoded directly in English inside JSX without `t(...)`.
3. **Clinical / Dental Chart Specifics:** Hardcoded English month names, status badges, and action tooltips.
4. **Platform Super Admin Subsystem (140+ instances across 10 pages):** The entire Super Admin portal under `src/app/admin/*` and `PlatformAdminApp.tsx` is completely untranslated into Arabic and lacks `useLocale()` hooks.
5. **Starter Template Artifacts (115+ instances):** Unused UI catalog components in `src/components/user-profile/*` and `src/components/form/form-elements/*` retained from the TailAdmin starter template.

> **Implementation Update (October 2026):** **Categories 1, 2, 3, 4, 5, 6, 7, 8, 9, and 10 have been successfully implemented and translated into Arabic.** All missing dictionary keys have been added to both `ar.ts` and `en.ts`, app header / sidebar toggles and menus localized, floating toasts, modals, pagination navigation labels, multi-select placeholders, and API error RTL fallbacks translated, and 404 / error fallback pages fully localized in Arabic mode.

---

## Category 1: Missing Translation Keys in Dictionaries (`ar.ts`) - ✅ COMPLETED

These are strings where the developer wrapped text in `t("path.to.key", "English fallback")`, but the key was missing from `src/lib/i18n/dictionaries/ar.ts`. All 26 keys have now been added and verified in both `ar.ts` and `en.ts`.

| # | File Path | Key Called | Original English Text | Arabic Translation (الترجمة العربية) | Status | Notes / UI Location |
|---|-----------|------------|-----------------------|--------------------------------------|--------|---------------------|
| 1 | `src/app/(admin)/patients/page.tsx:151` | `nav.odontogram` | "Odontogram & Dental Chart" | "مخطط وسجل الأسنان" | ✅ Translated | Patients page sub-tab link |
| 2 | `src/app/(admin)/profile/page.tsx:59` | `profile.logoUpdateSuccess` | "Clinic logo updated." | "تم تحديث شعار العيادة بنجاح." | ✅ Translated | Toast on clinic logo upload |
| 3 | `src/app/(admin)/profile/page.tsx:136` | `common.required` | "This field is required" | "هذا الحقل مطلوب" | ✅ Translated | Form validation error |
| 4 | `src/app/(admin)/profile/page.tsx:139` | `common.required` | "This field is required" | "هذا الحقل مطلوب" | ✅ Translated | Form validation error |
| 5 | `src/app/(admin)/profile/page.tsx:145` | `auth.passwordTooShort` | "Password must be at least 8 characters" | "يجب ألا تقل كلمة المرور عن 8 أحرف" | ✅ Translated | Password validation error |
| 6 | `src/app/(admin)/profile/page.tsx:315` | `profile.clinicBranding` | "Clinic Branding" | "الهوية البصرية للعيادة" | ✅ Translated | Profile section heading |
| 7 | `src/app/(admin)/profile/page.tsx:318` | `profile.clinicBrandingDesc` | "Upload your clinic logo. It appears in the top-left sidebar and mobile header for your staff." | "ارفع شعار عيادتك. يظهر في أعلى الشريط الجانبي ورأس الصفحة للموظفين." | ✅ Translated | Profile branding description |
| 8 | `src/app/(admin)/profile/page.tsx:329` | `profile.uploadingLogo` | "Uploading..." | "جارٍ الرفع..." | ✅ Translated | Logo upload button loading state |
| 9 | `src/app/(admin)/profile/page.tsx:329` | `profile.uploadLogo` | "Replace clinic logo" | "استبدال شعار العيادة" | ✅ Translated | Logo upload button label |
| 10 | `src/app/(admin)/profile/page.tsx:339` | `profile.logoHint` | "PNG, JPG, WebP, or SVG. Max 2 MB." | "بصيغة PNG أو JPG أو WebP أو SVG بحد أقصى 2 ميجابايت." | ✅ Translated | File upload helper hint |
| 11 | `src/components/header/UserDropdown.tsx:130` | `auth.logout` | "Sign out" | "تسجيل الخروج" | ✅ Translated | Top header user profile menu sign-out button |
| 12 | `src/features/appointments/components/AppointmentDetailModal.tsx:264` | `appointments.linkedTreatments` | "Treatments for this appointment" | "العلاجات المرتبطة بهذا الموعد" | ✅ Translated | Appointment details modal section header |
| 13 | `src/features/appointments/components/CalendarWeeklyGrid.tsx:772` | `appointments.filterDoctor` | "Doctor" | "الطبيب" | ✅ Translated | Doctor filter label in weekly calendar |
| 14 | `src/features/appointments/components/CalendarWeeklyGrid.tsx:783` | `appointments.allDoctors` | "All Doctors" | "جميع الأطباء" | ✅ Translated | Doctor filter 'All' button |
| 15 | `src/features/appointments/components/CalendarWeeklyGrid.tsx:1031` | `appointments.moreInSlot` | "more" | "إضافي" | ✅ Translated | Overflow badge on weekly grid slot (e.g., +2 more) |
| 16 | `src/features/appointments/components/CalendarWeeklyGrid.tsx:1050` | `appointments.slotAppointments` | "Appointments in this slot" | "المواعيد في هذا الوقت" | ✅ Translated | Popover dialog aria-label |
| 17 | `src/features/appointments/components/CalendarWeeklyGrid.tsx:1056` | `appointments.slotAppointments` | "Appointments in this slot" | "المواعيد في هذا الوقت" | ✅ Translated | Popover dialog header |
| 18 | `src/features/dashboard/components/DentalDashboard.tsx:181` | `dashboard.tabs.label` | "Dashboard sections" | "أقسام لوحة التحكم" | ✅ Translated | Accessible tab list label |
| 19 | `src/features/dashboard/components/FinancialTabHeader.tsx:33` | `common.to` | "to" | "إلى" | ✅ Translated | Date range separator (e.g. 1 Jan to 31 Jan) |
| 20 | `src/features/inventory/components/InventoryFormModal.tsx:119` | `inventory.updateSuccess` | "Inventory item updated successfully" | "تم تحديث صنف المخزون بنجاح" | ✅ Translated | Toast notification |
| 21 | `src/features/inventory/components/InventoryFormModal.tsx:131` | `inventory.createSuccess` | "Inventory item created successfully" | "تمت إضافة صنف المخزون بنجاح" | ✅ Translated | Toast notification |
| 22 | `src/features/inventory/components/StockTransactionModal.tsx:112` | `inventory.transactionType` | "Transaction Type" | "نوع الحركة المخزنية" | ✅ Translated | Stock transaction form field label |
| 23 | `src/features/odontogram/components/WholeMouthStatusSection.tsx:65` | `odontogram.wholeMouthStatusButton` | "Whole-mouth status ({count})" | "حالة كامل الفم ({count})" | ✅ Translated | Toggle button on odontogram |
| 24 | `src/features/treatments/components/CreateTreatmentForm.tsx:122` | `patientProfile.teeth` | "Teeth" | "الأسنان" | ✅ Translated | Teeth selector field label |
| 25 | `src/features/treatments/components/ServiceSelect.tsx:62` | `patientProfile.service` | "Service" | "الخدمة / الإجراء" | ✅ Translated | Service dropdown selector label |

---

## Category 2: Appointments & Calendar Module - ✅ COMPLETED

Untranslated text identified in calendar grids, appointment list views, date pickers, and appointment modals. All instances have been fully translated and localized.

| # | File Path | Element / Attribute | Original English Text | Arabic Translation (الترجمة العربية) | Status | Notes / Context |
|---|-----------|---------------------|-----------------------|--------------------------------------|--------|-----------------|
| 1 | `src/features/appointments/components/CalendarView.tsx:198-201` | Array literals (Month names) | `"Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"` | `"يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"` | ✅ Localized | Formatted calendar date navigation header dynamically switches by locale |
| 2 | `src/features/appointments/components/CalendarView.tsx:470` | `title` attribute | "Previous" | "السابق" | ✅ Localized | Calendar date navigation previous button with `t("common.previous")` |
| 3 | `src/features/appointments/components/CalendarView.tsx:471` | `aria-label` attribute | "Previous date" | "التاريخ السابق" | ✅ Localized | Accessible label with `t("appointments.previousDate")` |
| 4 | `src/features/appointments/components/CalendarView.tsx:484` | `title` attribute | "Next" | "التالي" | ✅ Localized | Calendar date navigation next button with `t("common.next")` |
| 5 | `src/features/appointments/components/CalendarView.tsx:485` | `aria-label` attribute | "Next date" | "التاريخ التالي" | ✅ Localized | Accessible label with `t("appointments.nextDate")` |
| 6 | `src/features/appointments/components/CalendarView.tsx:137` | String fallback in error handler | "Failed to load appointments" | "تعذر تحميل المواعيد" | ✅ Localized | Localized error fallback using `t("appointments.loadFailed")` |
| 7 | `src/features/appointments/components/CalendarMonthlyGrid.tsx:215` | JSX text | `+{cell.appointments.length - 3} more` ("more") | `+{cell.appointments.length - 3} إضافي` | ✅ Localized | Localized overflow indicator using `t("appointments.moreInSlot")` |
| 8 | `src/features/appointments/components/CalendarWeeklyGrid.tsx:772` | `t()` fallback string | "Doctor" | "الطبيب" | ✅ Translated | Key `appointments.filterDoctor` defined in `ar.ts` & `en.ts` |
| 9 | `src/features/appointments/components/CalendarWeeklyGrid.tsx:783` | `t()` fallback string | "All Doctors" | "جميع الأطباء" | ✅ Translated | Key `appointments.allDoctors` defined in `ar.ts` & `en.ts` |
| 10 | `src/features/appointments/components/CalendarWeeklyGrid.tsx:1031` | `t()` fallback string | "more" | "إضافي" | ✅ Translated | Key `appointments.moreInSlot` defined in `ar.ts` & `en.ts` |
| 11 | `src/features/appointments/components/CalendarWeeklyGrid.tsx:1050` | `t()` fallback string | "Appointments in this slot" | "المواعيد في هذا الوقت" | ✅ Translated | Key `appointments.slotAppointments` defined in `ar.ts` & `en.ts` |
| 12 | `src/features/appointments/components/CalendarWeeklyGrid.tsx:1056` | `t()` fallback string | "Appointments in this slot" | "المواعيد في هذا الوقت" | ✅ Translated | Key `appointments.slotAppointments` defined in `ar.ts` & `en.ts` |
| 13 | `src/features/appointments/components/AppointmentDetailModal.tsx:264` | `t()` fallback string | "Treatments for this appointment" | "العلاجات المرتبطة بهذا الموعد" | ✅ Translated | Key `appointments.linkedTreatments` defined in `ar.ts` & `en.ts` |

---

## Category 3: Patient Management & Records - ✅ COMPLETED

Untranslated text identified across patient listings, patient profiles, registration forms, and X-ray sections. All instances have been fully translated and verified.

| # | File Path | Element / Attribute | Original English Text | Arabic Translation (الترجمة العربية) | Status | Notes / Context |
|---|-----------|---------------------|-----------------------|--------------------------------------|--------|-----------------|
| 1 | `src/app/(admin)/patients/page.tsx:151` | `t()` fallback string | "Odontogram & Dental Chart" | "مخطط وسجل الأسنان" | ✅ Translated | Key `nav.odontogram` defined in `ar.ts` & `en.ts` |
| 2 | `src/app/(admin)/patients/page.tsx:152` | `t()` fallback string | "Odontogram & Dental Chart" | "مخطط وسجل الأسنان" | ✅ Translated | Key `nav.odontogram` defined in `ar.ts` & `en.ts` |
| 3 | `src/features/patients/components/PatientXrayScansSection.tsx:167` | `t()` fallback string | "Remove this X-ray / scan file? This cannot be undone." | "هل أنت متأكد من حذف ملف الأشعة / الفحص هذا؟ لا يمكن التراجع عن هذا الإجراء." | ✅ Translated | Key `patients.xrayDeleteConfirm` verified and polished in `ar.ts` |

---

## Category 4: Clinical Treatments & Odontogram - ✅ COMPLETED

Untranslated text identified in tooth record management, treatment cards, service pickers, and whole-mouth actions. All instances have been translated and status label helpers provided.

| # | File Path | Element / Attribute | Original English Text | Arabic Translation (الترجمة العربية) | Status | Notes / Context |
|---|-----------|---------------------|-----------------------|--------------------------------------|--------|-----------------|
| 1 | `src/features/treatments/components/CreateTreatmentForm.tsx:122` | `t()` fallback string | "Teeth" | "الأسنان" | ✅ Translated | Key `patientProfile.teeth` defined in `ar.ts` & `en.ts` |
| 2 | `src/features/treatments/components/ServiceSelect.tsx:62` | `t()` fallback string | "Service" | "الخدمة / الإجراء" | ✅ Translated | Key `patientProfile.service` defined in `ar.ts` & `en.ts` |
| 3 | `src/features/treatments/components/TreatmentCard.tsx:199` | `t()` fallback string | "Delete this treatment? This cannot be undone." | "هل أنت متأكد من حذف هذا الإجراء العلاجي؟ لا يمكن التراجع عن هذا الإجراء." | ✅ Translated | Key `patientProfile.deleteConfirm` polished in `ar.ts` |
| 4 | `src/features/odontogram/components/WholeMouthStatusSection.tsx:65` | `t()` fallback string | "Whole-mouth status ({count})" | "حالة كامل الفم ({count})" | ✅ Translated | Key `odontogram.wholeMouthStatusButton` defined in `ar.ts` & `en.ts` |
| 5 | `src/features/treatments/utils/toothTreatmentStatus.ts:11` | Object literal `label` | "Failed" | "فشل" | ✅ Localized | Added to `DERIVED_STATUS_LABELS` & `enums.toothTreatmentStatus` |
| 6 | `src/features/treatments/utils/toothTreatmentStatus.ts:12` | Object literal `label` | "In progress" | "قيد التنفيذ" | ✅ Localized | Added to `DERIVED_STATUS_LABELS` & `enums.toothTreatmentStatus` |
| 7 | `src/features/treatments/utils/toothTreatmentStatus.ts:13` | Object literal `label` | "Planned" | "مخطط" | ✅ Localized | Added to `DERIVED_STATUS_LABELS` & `enums.toothTreatmentStatus` |
| 8 | `src/features/treatments/utils/toothTreatmentStatus.ts:14` | Object literal `label` | "Completed" | "مكتمل" | ✅ Localized | Added to `DERIVED_STATUS_LABELS` & `enums.toothTreatmentStatus` |
| 9 | `src/features/treatments/utils/toothTreatmentStatus.ts:15` | Object literal `label` | "None" | "لا يوجد" | ✅ Localized | Added to `DERIVED_STATUS_LABELS` & `enums.toothTreatmentStatus` |

---

## Category 5: Inventory Management Module - ✅ COMPLETED

Untranslated text identified in inventory forms, transaction modals, and alerts.

| # | File Path | Element / Attribute | Original English Text | Suggested Arabic Translation (الترجمة المقترحة) | Status | Notes / Context |
|---|-----------|---------------------|-----------------------|------------------------------------------------|--------|-----------------|
| 1 | `src/features/inventory/components/InventoryFormModal.tsx:119` | `t()` fallback string | "Inventory item updated successfully" | "تم تحديث صنف المخزون بنجاح" | ✅ Translated | Toast message on update (`inventory.updateSuccess`) |
| 2 | `src/features/inventory/components/InventoryFormModal.tsx:131` | `t()` fallback string | "Inventory item created successfully" | "تمت إضافة صنف المخزون بنجاح" | ✅ Translated | Toast message on create (`inventory.createSuccess`) |
| 3 | `src/features/inventory/components/StockTransactionModal.tsx:112` | `t()` fallback string | "Transaction Type" | "نوع الحركة المخزنية" | ✅ Translated | Radio group form label (`inventory.transactionType`) |
| 4 | `src/app/(admin)/inventory/page.tsx:149` | `t()` fallback string | `Deactivate "${item.name}"?` | `تعطيل الصنف "${item.name}"؟` | ✅ Translated | Confirmation dialog when deactivating inventory item (`inventory.deactivateConfirmItem`) |

---

## Category 6: Dashboard & Analytics Module - ✅ COMPLETED

Untranslated text in dashboard statistics cards, charts, and date filters.

| # | File Path | Element / Attribute | Original English Text | Suggested Arabic Translation (الترجمة المقترحة) | Status | Notes / Context |
|---|-----------|---------------------|-----------------------|------------------------------------------------|--------|-----------------|
| 1 | `src/features/dashboard/components/DentalDashboard.tsx:181` | `t()` fallback string | "Dashboard sections" | "أقسام لوحة التحكم" | ✅ Translated | Accessible tab list navigation label (`dashboard.sections`) |
| 2 | `src/features/dashboard/components/FinancialTabHeader.tsx:33` | `t()` fallback string | "to" | "إلى" | ✅ Translated | Date range separator (`common.to`) |
| 3 | `src/features/dashboard/components/TodayAppointmentsCard.tsx:470` | `title` attribute | "More options" | "خيارات إضافية" | ✅ Translated | Doctor column header menu icon tooltip & aria-label (`common.moreOptions`) |

---

## Category 7: Reports & Audit Logs Module - ✅ COMPLETED

Untranslated text identified in the clinical reports and audit logs tabs.

| # | File Path | Element / Attribute | Original English Text | Suggested Arabic Translation (الترجمة المقترحة) | Status | Notes / Context |
|---|-----------|---------------------|-----------------------|------------------------------------------------|--------|-----------------|
| 1 | `src/features/reports/components/AuditLogsTab.tsx:198` | `<option>` JSX text | "Patient" | "مريض" | ✅ Translated | Resource filter & table / modal cell (`reports.resources.patient`) |
| 2 | `src/features/reports/components/AuditLogsTab.tsx:199` | `<option>` JSX text | "Appointment" | "موعد" | ✅ Translated | Resource filter & table / modal cell (`reports.resources.appointment`) |
| 3 | `src/features/reports/components/AuditLogsTab.tsx:200` | `<option>` JSX text | "Invoice" | "فاتورة" | ✅ Translated | Resource filter & table / modal cell (`reports.resources.invoice`) |
| 4 | `src/features/reports/components/AuditLogsTab.tsx:201` | `<option>` JSX text | "Payment" | "دفعة / سداد" | ✅ Translated | Resource filter & table / modal cell (`reports.resources.payment`) |
| 5 | `src/features/reports/components/AuditLogsTab.tsx:202` | `<option>` JSX text | "Inventory Item" | "صنف مخزون" | ✅ Translated | Resource filter & table / modal cell (`reports.resources.inventoryItem`) |
| 6 | `src/features/reports/components/AuditLogsTab.tsx:203` | `<option>` JSX text | "Inventory Transaction" | "حركة مخزنية" | ✅ Translated | Resource filter & table / modal cell (`reports.resources.inventoryTransaction`) |
| 7 | `src/features/reports/components/AuditLogsTab.tsx:204` | `<option>` JSX text | "User / Staff" | "مستخدم / موظف" | ✅ Translated | Resource filter & table / modal cell (`reports.resources.user`) |

---

## Category 8: Staff & Profile Management - ✅ COMPLETED

Untranslated text identified in staff lists, staff modals, and user profile / clinic branding settings.

| # | File Path | Element / Attribute | Original English Text | Suggested Arabic Translation (الترجمة المقترحة) | Status | Notes / Context |
|---|-----------|---------------------|-----------------------|------------------------------------------------|--------|-----------------|
| 1 | `src/app/(admin)/profile/page.tsx:59` | `t()` fallback string | "Clinic logo updated." | "تم تحديث شعار العيادة بنجاح." | ✅ Translated | Toast on logo upload success (`profile.logoUpdateSuccess`) |
| 2 | `src/app/(admin)/profile/page.tsx:96` | `t()` fallback string | "Remove your profile photo?" | "هل تريد إزالة صورتك الشخصية؟" | ✅ Translated | Confirmation prompt for profile photo removal (`profile.removePhotoConfirm`) |
| 3 | `src/app/(admin)/profile/page.tsx:136` | `t()` fallback string | "This field is required" | "هذا الحقل مطلوب" | ✅ Translated | Validation message for name field (`common.required`) |
| 4 | `src/app/(admin)/profile/page.tsx:139` | `t()` fallback string | "This field is required" | "هذا الحقل مطلوب" | ✅ Translated | Validation message for email field (`common.required`) |
| 5 | `src/app/(admin)/profile/page.tsx:145` | `t()` fallback string | "Password must be at least 8 characters" | "يجب ألا تقل كلمة المرور عن 8 أحرف" | ✅ Translated | Password length validation message (`profile.passwordMinLength`) |
| 6 | `src/app/(admin)/profile/page.tsx:315` | `t()` fallback string | "Clinic Branding" | "الهوية البصرية للعيادة" | ✅ Translated | Profile section title (`profile.clinicBranding`) |
| 7 | `src/app/(admin)/profile/page.tsx:318` | `t()` fallback string | "Upload your clinic logo. It appears in the top-left sidebar and mobile header for your staff." | "ارفع شعار عيادتك. يظهر في أعلى الشريط الجانبي ورأس الصفحة للموظفين." | ✅ Translated | Clinic logo section subtitle (`profile.clinicBrandingSubtitle`) |
| 8 | `src/app/(admin)/profile/page.tsx:329` | `t()` fallback string | "Uploading..." | "جارٍ الرفع..." | ✅ Translated | Logo file upload loading state (`profile.uploading`) |
| 9 | `src/app/(admin)/profile/page.tsx:329` | `t()` fallback string | "Replace clinic logo" | "استبدال شعار العيادة" | ✅ Translated | Upload button label (`profile.replaceClinicLogo`) |
| 10 | `src/app/(admin)/profile/page.tsx:339` | `t()` fallback string | "PNG, JPG, WebP, or SVG. Max 2 MB." | "بصيغة PNG أو JPG أو WebP أو SVG بحد أقصى 2 ميجابايت." | ✅ Translated | File format upload hint (`profile.logoHint`) |
| 11 | `src/app/(admin)/staff/page.tsx:407` | `aria-label` attribute | "Clear search" | "مسح البحث" | ✅ Translated | Search input clear button accessible label (`common.clearSearch`) |
| 12 | `src/app/(admin)/expenses/page.tsx:89` | `t()` fallback string | "Are you sure you want to delete this expense?" | "هل أنت متأكد من حذف هذا المصروف؟" | ✅ Translated | Expense deletion confirmation prompt (`expenses.confirmDelete`) |

---

## Category 9: Layout, Navigation & Shared UI Components - ✅ COMPLETED

Untranslated text in the global application header, sidebar, toast containers, modal wrappers, tables, and pagination.

| # | File Path | Element / Attribute | Original English Text | Suggested Arabic Translation (الترجمة المقترحة) | Status | Notes / Context |
|---|-----------|---------------------|-----------------------|------------------------------------------------|--------|-----------------|
| 1 | `src/components/header/UserDropdown.tsx:39` | `aria-label` attribute | "User profile menu" | "قائمة الملف الشخصي للمستخدم" | ✅ Translated | Header avatar button accessible label (`common.userProfileMenu`) |
| 2 | `src/components/header/UserDropdown.tsx:130` | `t()` fallback string | "Sign out" | "تسجيل الخروج" | ✅ Translated | Sign out button in dropdown menu (`auth.logout`) |
| 3 | `src/layout/AppHeader.tsx:36` | `aria-label` attribute | "Toggle Sidebar" | "تبديل الشريط الجانبي" | ✅ Translated | Sidebar hamburger toggle button accessible label (`common.toggleSidebar`) |
| 4 | `src/layout/SidebarWidget.tsx:10` | JSX text | "#1 Tailwind CSS Dashboard" | "لوحة تحكم عيادات الأسنان المتكاملة" | ✅ Translated | Promo widget title in sidebar footer (`sidebar.widgetTitle`) |
| 5 | `src/layout/SidebarWidget.tsx:13` | JSX text | "Leading Tailwind CSS Admin Template with 400+ UI Component and Pages." | "نظام إدارة العيادات الشامل مع إدارة المواعيد، المرضى، والمخزون." | ✅ Translated | Promo widget description in sidebar footer (`sidebar.widgetDesc`) |
| 6 | `src/layout/SidebarWidget.tsx:21` | JSX text | "Upgrade To Pro" | "الترقية للباقة الاحترافية" | ✅ Translated | Promo widget action link (`sidebar.upgradeToPro`) |
| 7 | `src/context/ToastContext.tsx:142` | `aria-label` attribute | "Dismiss toast" | "إغلاق الإشعار" | ✅ Translated | Close button on floating toast notification (`common.dismissToast`) |
| 8 | `src/components/common/TableToolbar.tsx:62` | `aria-label` attribute | "Clear search" | "مسح البحث" | ✅ Translated | Table search box clear button (`common.clearSearch`) |
| 9 | `src/components/common/PageBreadCrumb.tsx:24` | JSX text | "Home" | "الرئيسية" | ✅ Translated | Root breadcrumb link (`common.home`) |
| 10 | `src/components/common/ChartTab.tsx:21` | JSX text | "Monthly" | "شهري" | ✅ Translated | Chart interval tab button (`common.monthly`) |
| 11 | `src/components/common/ChartTab.tsx:30` | JSX text | "Quarterly" | "ربع سنوي" | ✅ Translated | Chart interval tab button (`common.quarterly`) |
| 12 | `src/components/common/ChartTab.tsx:39` | JSX text | "Annually" | "سنوي" | ✅ Translated | Chart interval tab button (`common.annually`) |
| 13 | `src/components/common/TenantStatusBanner.tsx:18` | JSX text | "Clinic account ({tenantName}) is currently inactive. API actions may be restricted. Please contact support." | "حساب العيادة ({tenantName}) موقوف حالياً. قد يتم تقييد بعض العمليات. يرجى التواصل مع الدعم الفني." | ✅ Translated | Global warning banner for inactive tenant clinics (`common.tenantInactiveBanner`) |
| 14 | `src/components/tables/Pagination.tsx:44` | `aria-label` attribute | "Pagination Navigation" | "التنقل بين الصفحات" | ✅ Translated | Accessible navigation label (`common.paginationNav`) |
| 15 | `src/components/tables/Pagination.tsx:57` | `aria-label` attribute | "Page 1" | "الصفحة 1" | ✅ Translated | Accessible first page button (`common.pageNumber`) |
| 16 | `src/components/tables/Pagination.tsx:69` | `aria-label` template | `Page ${page}` | `الصفحة ${page}` | ✅ Translated | Accessible page number button (`common.pageNumber`) |
| 17 | `src/components/tables/Pagination.tsx:84` | `aria-label` template | `Page ${totalPages}` | `الصفحة ${totalPages}` | ✅ Translated | Accessible last page button (`common.pageNumber`) |
| 18 | `src/components/ui/modal/index.tsx:86` | `aria-label` attribute | "Close modal" | "إغلاق النافذة" | ✅ Translated | Modal close (X) button accessible label (`common.closeModal`) |
| 19 | `src/components/form/MultiSelect.tsx:97` | `placeholder` attribute | "Select option" | "اختر خياراً" | ✅ Translated | Multi-select input placeholder (`common.selectOption`) |
| 20 | `src/lib/api/errors.ts:50` | Class fallback string | "An unexpected error occurred." | "حدث خطأ غير متوقع." | ✅ Translated | Base ApiError fallback display message (RTL / localized fallback) |

---

## Category 10: Error & Fallback Pages (404) - ✅ COMPLETED

Untranslated text on 404 and system error screens.

| # | File Path | Element / Attribute | Original English Text | Suggested Arabic Translation (الترجمة المقترحة) | Status | Notes / Context |
|---|-----------|---------------------|-----------------------|------------------------------------------------|--------|-----------------|
| 1 | `src/app/not-found.tsx:10` | JSX text | "ERROR" | "خطأ" | ✅ Translated | Error page main heading (`errorPages.error`) |
| 2 | `src/app/not-found.tsx:29` | JSX text | "We can’t seem to find the page you are looking for!" | "عذراً، لم نتمكن من العثور على الصفحة التي تبحث عنها!" | ✅ Translated | 404 descriptive message (`errorPages.notFoundMessage`) |
| 3 | `src/app/not-found.tsx:36` | JSX text | "Back to Home Page" | "العودة إلى الصفحة الرئيسية" | ✅ Translated | Navigation button back to dashboard (`errorPages.backToHome`) |
| 4 | `src/app/(full-width-pages)/(error-pages)/error-404/page.tsx:7` | `title` metadata | "Next.js Error 404 \| TailAdmin - Next.js Dashboard Template" | "خطأ 404 - الصفحة غير موجودة \| نظام إدارة العيادات" | ✅ Translated | Browser tab title |
| 5 | `src/app/(full-width-pages)/(error-pages)/error-404/page.tsx:17` | JSX text | "ERROR" | "خطأ" | ✅ Translated | Error page main heading (`errorPages.error`) |
| 6 | `src/app/(full-width-pages)/(error-pages)/error-404/page.tsx:36` | JSX text | "We can’t seem to find the page you are looking for!" | "عذراً، لم نتمكن من العثور على الصفحة التي تبحث عنها!" | ✅ Translated | 404 descriptive message (`errorPages.notFoundMessage`) |
| 7 | `src/app/(full-width-pages)/(error-pages)/error-404/page.tsx:43` | JSX text | "Back to Home Page" | "العودة إلى الصفحة الرئيسية" | ✅ Translated | Navigation button (`errorPages.backToHome`) |

---

## Category 11: Platform Super Admin Subsystem (`/admin/*`)

The entire Super Admin portal (used by platform operators to manage multi-tenant clinics, global users, memberships, and system-wide audit logs) is currently written **entirely in English with no i18n hook integration**.

### A. Shell & Layout (`src/features/platform-admin/` & `src/app/admin/layout.tsx`)

| # | File Path | Element | Original English Text | Suggested Arabic Translation (الترجمة المقترحة) | Notes |
|---|-----------|---------|-----------------------|------------------------------------------------|-------|
| 1 | `src/app/admin/layout.tsx:5` | `title` | "Platform Admin" | "إدارة المنصة" | Platform admin layout title |
| 2 | `src/features/platform-admin/PlatformAdminApp.tsx:24` | `label` | "Dashboard" | "لوحة التحكم" | Navigation item |
| 3 | `src/features/platform-admin/PlatformAdminApp.tsx:25` | `label` | "Clinics" | "العيادات" | Navigation item |
| 4 | `src/features/platform-admin/PlatformAdminApp.tsx:26` | `label` | "Users" | "المستخدمون" | Navigation item |
| 5 | `src/features/platform-admin/PlatformAdminApp.tsx:27` | `label` | "Memberships" | "العضويات" | Navigation item |
| 6 | `src/features/platform-admin/PlatformAdminApp.tsx:28` | `label` | "Roles" | "الأدوار والصلاحيات" | Navigation item |
| 7 | `src/features/platform-admin/PlatformAdminApp.tsx:29` | `label` | "Audit logs" | "سجلات التدقيق" | Navigation item |
| 8 | `src/features/platform-admin/PlatformAdminApp.tsx:95` | JSX text | "Platform" | "المنصة" | Header badge |
| 9 | `src/features/platform-admin/PlatformAdminApp.tsx:96` | JSX text | "Super Admin" | "المشرف العام" | Header title |
| 10 | `src/features/platform-admin/PlatformAdminApp.tsx:113` | JSX text | "Sign out" | "تسجيل الخروج" | Sign-out button |
| 11 | `src/features/platform-admin/ui.tsx:25` | JSX text | "No configuration issues." | "لا توجد مشاكل في الإعدادات." | Status card message |
| 12 | `src/features/platform-admin/ui.tsx:70` | JSX text | "Try again" | "إعادة المحاولة" | Error retry button |
| 13 | `src/features/platform-admin/ui.tsx:112` | JSX text | "records" | "سجل" | Pagination counter suffix |
| 14 | `src/features/platform-admin/ui.tsx:143` | JSX text | "Cancel" | "إلغاء" | Confirmation modal cancel button |
| 15 | `src/features/platform-admin/api.ts:73` | String fallback | "Request failed." | "فشل الطلب." | API client error fallback |

### B. Super Admin Login (`src/app/admin/login/page.tsx`)

| # | File Path | Element | Original English Text | Suggested Arabic Translation (الترجمة المقترحة) | Notes |
|---|-----------|---------|-----------------------|------------------------------------------------|-------|
| 1 | `src/app/admin/login/page.tsx:31` | JSX text | "Platform admin" | "إدارة المنصة" | Login badge |
| 2 | `src/app/admin/login/page.tsx:32` | JSX text | "Sign in" | "تسجيل الدخول" | Main login heading |
| 3 | `src/app/admin/login/page.tsx:33` | JSX text | "This console is for the platform administrator. Clinic owners, doctors, and assistants cannot sign in here." | "هذه اللوحة مخصصة لإدارة المنصة فقط. لا يمكن لمالكي العيادات أو الأطباء أو المساعدين تسجيل الدخول من هنا." | Notice banner |
| 4 | `src/app/admin/login/page.tsx:35` | JSX text | "Email" | "البريد الإلكتروني" | Form label |
| 5 | `src/app/admin/login/page.tsx:39` | JSX text | "Password" | "كلمة المرور" | Form label |

### C. Overview Dashboard (`src/app/admin/page.tsx`)

| # | File Path | Element | Original English Text | Suggested Arabic Translation (الترجمة المقترحة) | Notes |
|---|-----------|---------|-----------------------|------------------------------------------------|-------|
| 1 | `src/app/admin/page.tsx:24` | String fallback | "Unable to load the dashboard." | "تعذر تحميل لوحة التحكم." | Error state message |
| 2 | `src/app/admin/page.tsx:42` | JSX text | "Platform overview" | "نظرة عامة على المنصة" | Page heading |
| 3 | `src/app/admin/page.tsx:43` | JSX text | "Clinic access, ownership, and recent administrative activity." | "صلاحيات العيادات، الملكية، والنشاط الإداري الأخير." | Page subtitle |
| 4 | `src/app/admin/page.tsx:54` | `title` | "Recently created clinics" | "العيادات المُنشأة حديثاً" | Section title |
| 5 | `src/app/admin/page.tsx:55` | `emptyTitle` | "No clinics yet" | "لا توجد عيادات حتى الآن" | Empty state title |
| 6 | `src/app/admin/page.tsx:69` | `title` | "Recently suspended or activated" | "العيادات المعلقة أو المُفعلة مؤخراً" | Section title |
| 7 | `src/app/admin/page.tsx:70` | `emptyTitle` | "No status changes" | "لا توجد تغييرات في الحالة" | Empty state title |
| 8 | `src/app/admin/page.tsx:75` | `title` | "Recent admin activity" | "النشاط الإداري الأخير" | Section title |
| 9 | `src/app/admin/page.tsx:76` | `emptyTitle` | "No activity yet" | "لا يوجد نشاط حتى الآن" | Empty state title |

### D. Clinics Management (`src/app/admin/clinics/page.tsx`)

| # | File Path | Element | Original English Text | Suggested Arabic Translation (الترجمة المقترحة) | Notes |
|---|-----------|---------|-----------------------|------------------------------------------------|-------|
| 1 | `src/app/admin/clinics/page.tsx:54` | JSX text | "Clinics" | "العيادات" | Page title |
| 2 | `src/app/admin/clinics/page.tsx:55` | JSX text | "Add a clinic, then assign its owner from the clinic page." | "أضف عيادة، ثم عيّن مالكها من صفحة تفاصيل العيادة." | Page description |
| 3 | `src/app/admin/clinics/page.tsx:57` | `title` | "Add clinic" | "إضافة عيادة" | Card title |
| 4 | `src/app/admin/clinics/page.tsx:59` | `placeholder` / `aria-label` | "Clinic name" | "اسم العيادة" | Input field |
| 5 | `src/app/admin/clinics/page.tsx:60` | `placeholder` / `aria-label` | "subdomain" / "Subdomain" | "النطاق الفرعي" | Subdomain input |
| 6 | `src/app/admin/clinics/page.tsx:61` | `placeholder` / `aria-label` | "Locale" | "اللغة الافتراضية" | Locale input |
| 7 | `src/app/admin/clinics/page.tsx:62` | JSX text | "Add clinic" | "إضافة العيادة" | Submit button |
| 8 | `src/app/admin/clinics/page.tsx:68` | `placeholder` | "Search name or subdomain" | "البحث بالاسم أو النطاق الفرعي" | Search input |
| 9 | `src/app/admin/clinics/page.tsx:70` | `<option>` | "All statuses" | "جميع الحالات" | Filter option |
| 10 | `src/app/admin/clinics/page.tsx:71` | `<option>` | "Active" | "نشطة" | Filter option |
| 11 | `src/app/admin/clinics/page.tsx:72` | `<option>` | "Suspended" | "موقوفة" | Filter option |
| 12 | `src/app/admin/clinics/page.tsx:75` | `<option>` | "All clinics" | "جميع العيادات" | Filter option |
| 13 | `src/app/admin/clinics/page.tsx:76` | `<option>` | "No members" | "بدون أعضاء" | Filter option |
| 14 | `src/app/admin/clinics/page.tsx:77` | `<option>` | "No active owner" | "بدون مالك نشط" | Filter option |
| 15 | `src/app/admin/clinics/page.tsx:78` | `<option>` | "No doctors" | "بدون أطباء" | Filter option |
| 16 | `src/app/admin/clinics/page.tsx:79` | `<option>` | "Inactive memberships" | "عضويات غير نشطة" | Filter option |
| 17 | `src/app/admin/clinics/page.tsx:80` | `<option>` | "Deactivated owner" | "مالك معطل" | Filter option |
| 18 | `src/app/admin/clinics/page.tsx:81` | `<option>` | "Duplicate name" | "اسم مكرر" | Filter option |
| 19 | `src/app/admin/clinics/page.tsx:82` | `<option>` | "Suspended with active members" | "موقوفة مع وجود أعضاء نشطين" | Filter option |
| 20 | `src/app/admin/clinics/page.tsx:86` | `emptyTitle` | "No clinics found" | "لم يتم العثور على عيادات" | Empty state title |
| 21 | `src/app/admin/clinics/page.tsx:92` | Table header `<th>` | "Clinic" | "العيادة" | Table column |
| 22 | `src/app/admin/clinics/page.tsx:93` | Table header `<th>` | "Status" | "الحالة" | Table column |
| 23 | `src/app/admin/clinics/page.tsx:94` | Table header `<th>` | "Owners" | "المالكون" | Table column |
| 24 | `src/app/admin/clinics/page.tsx:95` | Table header `<th>` | "Doctors" | "الأطباء" | Table column |
| 25 | `src/app/admin/clinics/page.tsx:96` | Table header `<th>` | "Members" | "الأعضاء" | Table column |
| 26 | `src/app/admin/clinics/page.tsx:97` | Table header `<th>` | "Created" | "تاريخ الإنشاء" | Table column |

### E. Clinic Details & Configuration (`src/app/admin/clinics/[id]/page.tsx`)

| # | File Path | Element | Original English Text | Suggested Arabic Translation (الترجمة المقترحة) | Notes |
|---|-----------|---------|-----------------------|------------------------------------------------|-------|
| 1 | `src/app/admin/clinics/[id]/page.tsx:134` | String fallback | "Clinic not found." | "العيادة غير موجودة." | Error state |
| 2 | `src/app/admin/clinics/[id]/page.tsx:140` | Breadcrumb link | "Clinics" | "العيادات" | Breadcrumb |
| 3 | `src/app/admin/clinics/[id]/page.tsx:142` | JSX text | "· created", "· last activity" | "· أُنشئت في", "· آخر نشاط" | Metadata badges |
| 4 | `src/app/admin/clinics/[id]/page.tsx:148` | `title` | "Membership" | "العضوية والمستخدمون" | Card title |
| 5 | `src/app/admin/clinics/[id]/page.tsx:150` | `<dt>` text | "Active owners" | "المالكون النشطون" | Definition term |
| 6 | `src/app/admin/clinics/[id]/page.tsx:151` | `<dt>` text | "Doctors" | "الأطباء" | Definition term |
| 7 | `src/app/admin/clinics/[id]/page.tsx:152` | `<dt>` text | "Members" | "إجمالي الأعضاء" | Definition term |
| 8 | `src/app/admin/clinics/[id]/page.tsx:153` | `<dt>` text | "Inactive" | "الأعضاء غير النشطين" | Definition term |
| 9 | `src/app/admin/clinics/[id]/page.tsx:156` | `title` | "Configuration" | "إعدادات العيادة" | Card title |
| 10 | `src/app/admin/clinics/[id]/page.tsx:159` | `title` | "Access" | "حالة الوصول" | Card title |
| 11 | `src/app/admin/clinics/[id]/page.tsx:160` | JSX text | "Suspending blocks clinic sign-in. It does not delete patients, invoices, or memberships." | "تعليق العيادة يمنع تسجيل الدخول إليها. لا يؤدي ذلك إلى حذف المرضى أو الفواتير أو العضويات." | Access info note |
| 12 | `src/app/admin/clinics/[id]/page.tsx:162` | Button text | "Activate clinic" | "تفعيل العيادة" | Action button |
| 13 | `src/app/admin/clinics/[id]/page.tsx:164` | Button text | "Suspend clinic" | "تعليق العيادة" | Action button |
| 14 | `src/app/admin/clinics/[id]/page.tsx:168` | `title` | "Safe settings" | "الإعدادات الأساسية" | Card title |
| 15 | `src/app/admin/clinics/[id]/page.tsx:173` | Button text | "Save settings" | "حفظ الإعدادات" | Action button |
| 16 | `src/app/admin/clinics/[id]/page.tsx:176` | `title` | "Add an owner or role" | "إضافة مالك أو دور جديد" | Card title |
| 17 | `src/app/admin/clinics/[id]/page.tsx:177` | JSX text | "Create a new account for this clinic, or give an existing user a role here. A role belongs to this clinic only." | "أنشئ حساباً جديداً لهذه العيادة أو امنح مستخدماً حالياً دوراً فيها. ينطبق هذا الدور على هذه العيادة فقط." | Form description |
| 18 | `src/app/admin/clinics/[id]/page.tsx:179` | `placeholder` | "Full name" | "الاسم الكامل" | Input field |
| 19 | `src/app/admin/clinics/[id]/page.tsx:180` | `placeholder` | "Email" | "البريد الإلكتروني" | Input field |
| 20 | `src/app/admin/clinics/[id]/page.tsx:181` | `placeholder` | "Password" | "كلمة المرور" | Input field |
| 21 | `src/app/admin/clinics/[id]/page.tsx:185` | Button text | "Add to this clinic" | "إضافة إلى هذه العيادة" | Submit button |
| 22 | `src/app/admin/clinics/[id]/page.tsx:188` | `placeholder` | "Search an existing user" | "البحث عن مستخدم حالي" | Search input |
| 23 | `src/app/admin/clinics/[id]/page.tsx:190` | `<option>` | "Select a user" | "اختر مستخدماً" | Dropdown placeholder |
| 24 | `src/app/admin/clinics/[id]/page.tsx:196` | Button text | "Add role to selected user" | "إسناد الدور للمستخدم المختار" | Action button |
| 25 | `src/app/admin/clinics/[id]/page.tsx:199` | `title` | "Owners" | "مالكو العيادة" | Section title |
| 26 | `src/app/admin/clinics/[id]/page.tsx:200` | JSX text | "No owner memberships." | "لا توجد عضويات مالكين." | Empty state text |
| 27 | `src/app/admin/clinics/[id]/page.tsx:210` | `title` | "Members" | "أعضاء العيادة" | Section title |
| 28 | `src/app/admin/clinics/[id]/page.tsx:211` | JSX text | "This clinic has no members." | "لا يوجد أعضاء في هذه العيادة." | Empty state text |

### F. Users Management (`src/app/admin/users/page.tsx`)

| # | File Path | Element | Original English Text | Suggested Arabic Translation (الترجمة المقترحة) | Notes |
|---|-----------|---------|-----------------------|------------------------------------------------|-------|
| 1 | `src/app/admin/users/page.tsx:30` | JSX text | "Users" | "المستخدمون" | Page title |
| 2 | `src/app/admin/users/page.tsx:31` | JSX text | "A person can belong to more than one clinic. Roles shown here are per membership, not a global role." | "يمكن للمستخدم أن ينتمي لأكثر من عيادة. الأدوار المعروضة هنا تكون حسب العضوية وليست عامة." | Page subtitle |
| 3 | `src/app/admin/users/page.tsx:33` | `placeholder` | "Search name or email" | "البحث بالاسم أو البريد الإلكتروني" | Search input |
| 4 | `src/app/admin/users/page.tsx:35` | `<option>` | "Any account status" | "جميع حالات الحسابات" | Filter option |
| 5 | `src/app/admin/users/page.tsx:36` | `<option>` | "Active" | "نشط" | Filter option |
| 6 | `src/app/admin/users/page.tsx:37` | `<option>` | "Deactivated" | "معطل" | Filter option |
| 7 | `src/app/admin/users/page.tsx:40` | `emptyTitle` | "No users found" | "لم يتم العثور على مستخدمين" | Empty state |
| 8 | `src/app/admin/users/page.tsx:45` | Table header `<th>` | "User" | "المستخدم" | Table column |
| 9 | `src/app/admin/users/page.tsx:46` | Table header `<th>` | "Status" | "الحالة" | Table column |
| 10 | `src/app/admin/users/page.tsx:47` | Table header `<th>` | "Clinics" | "العيادات" | Table column |
| 11 | `src/app/admin/users/page.tsx:48` | Table header `<th>` | "Created" | "تاريخ الإنشاء" | Table column |
| 12 | `src/app/admin/users/page.tsx:49` | Table header `<th>` | "Last activity" | "آخر نشاط" | Table column |

### G. User Details & Memberships (`src/app/admin/users/[id]/page.tsx`)

| # | File Path | Element | Original English Text | Suggested Arabic Translation (الترجمة المقترحة) | Notes |
|---|-----------|---------|-----------------------|------------------------------------------------|-------|
| 1 | `src/app/admin/users/[id]/page.tsx:89` | String fallback | "User not found." | "المستخدم غير موجود." | Error state |
| 2 | `src/app/admin/users/[id]/page.tsx:95` | Breadcrumb link | "Users" | "المستخدمون" | Breadcrumb |
| 3 | `src/app/admin/users/[id]/page.tsx:103` | `title` | "Account" | "حالة الحساب" | Card title |
| 4 | `src/app/admin/users/[id]/page.tsx:104` | JSX text | "Deactivating this account signs them out everywhere. It does not delete their clinic records. The last active owner of a clinic cannot be deactivated." | "تعطيل هذا الحساب يؤدي لتسجيل خروجه من جميع الجلسات. لا يحذف ذلك سجلات العيادة. لا يمكن تعطيل المالك النشط الأخير للعيادة." | Account status note |
| 5 | `src/app/admin/users/[id]/page.tsx:107` | Button text | "Deactivate user" | "تعطيل المستخدم" | Action button |
| 6 | `src/app/admin/users/[id]/page.tsx:109` | Button text | "Activate user" | "تفعيل المستخدم" | Action button |
| 7 | `src/app/admin/users/[id]/page.tsx:111` | Button text | "Revoke sessions" | "إنهاء جميع الجلسات" | Action button |
| 8 | `src/app/admin/users/[id]/page.tsx:114` | `title` | "Notes" | "ملاحظات" | Card title |
| 9 | `src/app/admin/users/[id]/page.tsx:115` | `title` | "Add a clinic role" | "إضافة دور في عيادة" | Card title |
| 10 | `src/app/admin/users/[id]/page.tsx:116` | JSX text | "Assign owner, doctor, assistant, or receptionist for one clinic. Other clinics keep their own roles." | "عيّن المستخدم كمالك أو طبيب أو مساعد أو موظف استقبال في عيادة محددة. تحتفظ العيادات الأخرى بأدوارها." | Role description |
| 11 | `src/app/admin/users/[id]/page.tsx:118` | `placeholder` | "Search clinic" | "البحث عن عيادة" | Search input |
| 12 | `src/app/admin/users/[id]/page.tsx:120` | `<option>` | "Select a clinic" | "اختر عيادة" | Option placeholder |
| 13 | `src/app/admin/users/[id]/page.tsx:126` | Button text | "Add role" | "إضافة الدور" | Action button |
| 14 | `src/app/admin/users/[id]/page.tsx:129` | `title` | "Clinic memberships" | "عضويات العيادات" | Card title |
| 15 | `src/app/admin/users/[id]/page.tsx:130` | JSX text | "This user has no clinic memberships." | "لا توجد عضويات عيادات لهذا المستخدم." | Empty state text |
| 16 | `src/app/admin/users/[id]/page.tsx:137` | JSX text | "Effective role in this clinic:", "· account role" | "الدور الفعلي في هذه العيادة:", "· دور الحساب" | Role metadata |
| 17 | `src/app/admin/users/[id]/page.tsx:146` | Button text | "Revoke access" | "إلغاء الصلاحية" | Action button |
| 18 | `src/app/admin/users/[id]/page.tsx:156` | `title` | "Confirm this change" | "تأكيد هذا التغيير" | Confirmation modal title |

### H. Memberships Management (`src/app/admin/memberships/page.tsx`)

| # | File Path | Element | Original English Text | Suggested Arabic Translation (الترجمة المقترحة) | Notes |
|---|-----------|---------|-----------------------|------------------------------------------------|-------|
| 1 | `src/app/admin/memberships/page.tsx:90` | JSX text | "Memberships" | "العضويات" | Page title |
| 2 | `src/app/admin/memberships/page.tsx:91` | JSX text | "Roles belong to a clinic membership. Revoking access keeps the membership so it can be restored." | "تنتمي الأدوار إلى عضوية العيادة. إلغاء الصلاحية يبقي العضوية محفوظة لإمكانية استعادتها." | Page subtitle |
| 3 | `src/app/admin/memberships/page.tsx:94` | `title` | "Add a clinic membership" | "إضافة عضوية عيادة" | Card title |
| 4 | `src/app/admin/memberships/page.tsx:96` | `placeholder` | "Find user" | "البحث عن مستخدم" | Input field |
| 5 | `src/app/admin/memberships/page.tsx:98` | `<option>` | "Select a user" | "اختر مستخدماً" | Dropdown option |
| 6 | `src/app/admin/memberships/page.tsx:101` | `placeholder` | "Find clinic" | "البحث عن عيادة" | Input field |
| 7 | `src/app/admin/memberships/page.tsx:103` | `<option>` | "Select a clinic" | "اختر عيادة" | Dropdown option |
| 8 | `src/app/admin/memberships/page.tsx:109` | Button text | "Add membership" | "إضافة العضوية" | Submit button |
| 9 | `src/app/admin/memberships/page.tsx:113` | `placeholder` | "Search user or clinic" | "البحث بالمستخدم أو العيادة" | Filter input |
| 10 | `src/app/admin/memberships/page.tsx:115` | `<option>` | "Any role" | "جميع الأدوار" | Filter option |
| 11 | `src/app/admin/memberships/page.tsx:119` | `<option>` | "Any membership status" | "جميع حالات العضوية" | Filter option |
| 12 | `src/app/admin/memberships/page.tsx:120` | `<option>` | "Active" | "نشطة" | Filter option |
| 13 | `src/app/admin/memberships/page.tsx:121` | `<option>` | "Revoked" | "ملغاة" | Filter option |
| 14 | `src/app/admin/memberships/page.tsx:124` | `emptyTitle` | "No memberships" | "لا توجد عضويات" | Empty state |
| 15 | `src/app/admin/memberships/page.tsx:129` | Table header `<th>` | "User" | "المستخدم" | Table column |
| 16 | `src/app/admin/memberships/page.tsx:130` | Table header `<th>` | "Clinic" | "العيادة" | Table column |
| 17 | `src/app/admin/memberships/page.tsx:131` | Table header `<th>` | "Role in clinic" | "الدور في العيادة" | Table column |
| 18 | `src/app/admin/memberships/page.tsx:132` | Table header `<th>` | "Status" | "الحالة" | Table column |
| 19 | `src/app/admin/memberships/page.tsx:145` | Button text | "Revoke" | "إلغاء الصلاحية" | Action button |
| 20 | `src/app/admin/memberships/page.tsx:147` | Button text | "Restore" | "استعادة الصلاحية" | Action button |
| 21 | `src/app/admin/memberships/page.tsx:159` | `title` | "Revoke this membership?" | "هل تريد إلغاء هذه العضوية؟" | Confirmation modal title |

### I. Roles & Platform Audit Logs (`src/app/admin/roles/` & `src/app/admin/audit-logs/`)

| # | File Path | Element | Original English Text | Suggested Arabic Translation (الترجمة المقترحة) | Notes |
|---|-----------|---------|-----------------------|------------------------------------------------|-------|
| 1 | `src/app/admin/roles/page.tsx:29` | JSX text | "Roles and permissions" | "الأدوار والصلاحيات" | Page title |
| 2 | `src/app/admin/roles/page.tsx:31` | JSX text | "These are the clinic roles already enforced by the API. A role only applies inside the clinic membership that holds it." | "هذه هي أدوار العيادة المفروضة عبر واجهة التطبيق البرمجية (API). ينطبق كل دور داخل العيادة فقط." | Page subtitle |
| 3 | `src/app/admin/roles/page.tsx:40` | Table header `<th>` | "Permission" | "الصلاحية" | Table column |
| 4 | `src/app/admin/audit-logs/page.tsx:28` | JSX text | "Audit logs" | "سجلات التدقيق" | Page title |
| 5 | `src/app/admin/audit-logs/page.tsx:29` | JSX text | "Platform admin actions only. Clinic users cannot read this log." | "إجراءات مشرفي المنصة فقط. لا يمكن لمستخدمي العيادات الاطلاع على هذا السجل." | Page description |
| 6 | `src/app/admin/audit-logs/page.tsx:31` | `placeholder` | "Filter by action, for example clinic.suspended" | "تصفية حسب الإجراء، مثل clinic.suspended" | Filter input |
| 7 | `src/app/admin/audit-logs/page.tsx:33` | `emptyTitle` | "No audit events" | "لا توجد أحداث تدقيق" | Empty state |

---

## Category 12: Starter Template Legacy Components (Catalog/Demos)

The codebase retains several template demo components inherited from TailAdmin that are not actively mounted in the Dental SaaS workflows, but reside in the project codebase. If these components are reused or showcased in a design system catalog, they require the following translations:

### A. Template User Profile Cards (`src/components/user-profile/`)
- **`UserAddressCard.tsx`:** "Address" (العنوان), "Country" (الدولة), "United States" (الولايات المتحدة), "City/State" (المدينة / المنطقة), "Postal Code" (الرمز البريدي), "TAX ID" (الرقم الضريبي), "Edit" (تعديل), "Edit Address" (تعديل العنوان), "Update your details to keep your profile up-to-date." (حدّث بياناتك لإبقاء ملفك الشخصي محدثاً.), "Close" (إغلاق), "Save Changes" (حفظ التغييرات).
- **`UserInfoCard.tsx`:** "Personal Information" (المعلومات الشخصية), "First Name" (الاسم الأول), "Last Name" (اسم العائلة), "Email address" (البريد الإلكتروني), "Phone" (رقم الهاتف), "Bio" (نبذة شخصية), "Edit" (تعديل), "Edit Personal Information" (تعديل المعلومات الشخصية), "Social Links" (روابط التواصل الاجتماعي), "Facebook" (فيسبوك), "X.com" (إكس / تويتر), "Linkedin" (لينكد إن), "Instagram" (إنستغرام).
- **`UserMetaCard.tsx`:** "Edit" (تعديل), "Edit Personal Information" (تعديل المعلومات الشخصية), "Social Links" (روابط التواصل الاجتماعي).

### B. Template Form Elements (`src/components/form/form-elements/`)
- **`DefaultInputs.tsx`:** "Default Inputs" (الحقول الافتراضية), "Input" (حقل إدخال), "Input with Placeholder" (حقل مع نص توضيحي), "Select Input" (حقل اختيار), "Select an option" (اختر خياراً), "Password Input" (حقل كلمة المرور), "Enter your password" (أدخل كلمة المرور), "Date Picker Input" (حقل اختيار التاريخ), "Select a date" (اختر تاريخاً), "Time Picker Input" (حقل اختيار الوقت), "Input with Payment" (حقل الدفع), "Card number" (رقم البطاقة).
- **`DropZone.tsx`:** "Dropzone" (منطقة الإفلات), "Drag and drop your PNG, JPG, WebP, SVG images here or browse" (اسحب وأفلت صورك بصيغة PNG أو JPG أو WebP أو SVG هنا أو استعرض الملفات), "Browse File" (استعراض الملفات).
- **`FileInputExample.tsx`:** "File Input" (حقل رفع ملف), "Upload file" (رفع ملف).
- **`InputGroup.tsx`:** "Input Group" (مجموعة حقول), "Email" (البريد الإلكتروني), "Phone" (الهاتف).
- **`InputStates.tsx`:** "Input States" (حالات الحقول), "Enter your email" (أدخل بريدك الإلكتروني), "Disabled email" (بريد إلكتروني معطل).
- **`SelectInputs.tsx`:** "Select Inputs" (حقول الاختيار), "Select Option" (اختر خياراً), "Multiple Select Options" (خيارات اختيار متعدد), "Selected Values:" (القيم المختارة:).
- **`TextAreaInput.tsx`:** "Textarea input field" (حقل نصي متعدد الأسطر), "Description" (الوصف).
- **`ToggleSwitch.tsx`:** "Toggle switch input" (مفتاح التبديل), "Default" (افتراضي), "Checked" (مفعل), "Disabled" (معطل).
- **`CheckboxComponents.tsx`:** "Checkbox" (صندوق اختيار), "Default" (افتراضي), "Checked" (محدد), "Disabled" (معطل).
- **`RadioButtons.tsx`:** "Radio Buttons" (أزرار اختيار أحادي), "Default" (افتراضي), "Selected" (محدد), "Disabled" (معطل).
- **`VideosExample.tsx`:** "Video Ratio 16:9" (نسبة الفيديو 16:9), "Video Ratio 4:3" (نسبة الفيديو 4:3), "Video Ratio 21:9" (نسبة الفيديو 21:9), "Video Ratio 1:1" (نسبة الفيديو 1:1).

---

## Actionable Implementation Guide

To achieve 100% Arabic coverage across the entire frontend without introducing regressions, follow these phased recommendations:

### Phase 1: Add Missing Keys to Dictionaries (`ar.ts` & `en.ts`)
Add the 26 identified missing keys under their respective dictionary namespaces:
- `nav`: Add `odontogram: "مخطط وسجل الأسنان"`
- `auth`: Add `logout: "تسجيل الخروج"`, `passwordTooShort: "يجب ألا تقل كلمة المرور عن 8 أحرف"`
- `common`: Add `required: "هذا الحقل مطلوب"`, `to: "إلى"`
- `profile`: Add `logoUpdateSuccess`, `clinicBranding`, `clinicBrandingDesc`, `uploadingLogo`, `uploadLogo`, `logoHint`
- `appointments`: Add `linkedTreatments`, `filterDoctor`, `allDoctors`, `moreInSlot`, `slotAppointments`
- `dashboard`: Add `tabs.label: "أقسام لوحة التحكم"`
- `inventory`: Add `updateSuccess`, `createSuccess`, `transactionType`
- `odontogram`: Add `wholeMouthStatusButton: "حالة كامل الفم ({count})"`
- `patientProfile`: Add `teeth: "الأسنان"`, `service: "الخدمة"`

### Phase 2: Wrap Hardcoded JSX Attributes & Text in `t(...)`
1. **Calendar Views (`CalendarView.tsx`, `CalendarMonthlyGrid.tsx`):**
   - Replace the static English `monthNames` array with localized month formatting via `formatDate(date, locale, { month: "short" })` or dictionary lookup.
   - Replace `title="Previous"` and `title="Next"` with `t("common.previous")` and `t("common.next")`.
   - Localize "+{n} more" to `+${n} ${t("common.more", "المزيد")}`.
2. **Audit Logs Filter (`AuditLogsTab.tsx`):**
   - Wrap the `<option>` values in `t("reports.resourceTypes.patient")`, etc.
3. **Tenant Banner (`TenantStatusBanner.tsx`):**
   - Wrap warning message in `t("common.tenantInactiveWarning", "حساب العيادة ({name}) موقوف...")`.
4. **Header & Modals (`AppHeader.tsx`, `modal/index.tsx`, `ToastContext.tsx`, `Pagination.tsx`):**
   - Localize `aria-label="Toggle Sidebar"`, `aria-label="Close modal"`, `aria-label="Dismiss toast"`, and `aria-label="Pagination Navigation"`.

### Phase 3: Super Admin Portal Localization (`src/app/admin/*`)
1. Provide the Super Admin layout (`src/app/admin/layout.tsx`) with a `LocaleProvider` or connect it to the global `LocaleContext`.
2. Extract all strings from the 10 Super Admin pages into a dedicated `platformAdmin` dictionary section in `en.ts` and `ar.ts`.
3. Support RTL directionality (`dir="rtl"`) for Super Admin navigation and data tables.

---
*Report generated autonomously following full frontend AST and dictionary parity audit.*
