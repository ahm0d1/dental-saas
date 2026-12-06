export type PageTitleEntry = { key: string; fallback: string } | null;

/**
 * Tab title per route, first match wins (specific routes before their parents).
 * `null` = brand name only. Routes not listed keep their server metadata title
 * (e.g. the public /book and /manage portals, which use their own locale).
 */
const PAGE_TITLES: [RegExp, PageTitleEntry][] = [
  [/^\/$/, null],
  [/^\/signin$/, { key: "auth.signInButton", fallback: "Sign In" }],
  [/^\/forgot-password$/, { key: "auth.forgotPasswordTitle", fallback: "Reset Password" }],
  [/^\/reset-password$/, { key: "auth.resetPasswordTitle", fallback: "Set New Password" }],
  [/^\/error-404$/, { key: "errorPages.pageTitle404", fallback: "Page Not Found" }],

  [/^\/patients\/new$/, { key: "patients.createTitle", fallback: "Register New Patient" }],
  [/^\/patients\/[^/]+\/edit$/, { key: "patients.editTitle", fallback: "Edit Patient" }],
  [/^\/patients\/[^/]+\/odontogram$/, { key: "nav.odontogram", fallback: "Odontogram & Dental Chart" }],
  [/^\/patients\/[^/]+$/, { key: "patientProfile.title", fallback: "Patient Profile" }],
  [/^\/patients$/, { key: "nav.patients", fallback: "Patients" }],
  [/^\/appointments\/new$/, { key: "appointments.createTitle", fallback: "Schedule New Appointment" }],
  [/^\/calendar$/, { key: "nav.calendar", fallback: "Appointments" }],
  [/^\/booking-requests$/, { key: "nav.bookingRequests", fallback: "Booking requests" }],
  [/^\/waitlist$/, { key: "nav.waitlist", fallback: "Waitlist" }],
  [/^\/treatments\/new$/, { key: "services.createTitle", fallback: "Add Service" }],
  [/^\/treatments\/[^/]+\/edit$/, { key: "services.editTitle", fallback: "Edit Service" }],
  [/^\/treatments$/, { key: "nav.treatments", fallback: "Services" }],
  [/^\/inventory$/, { key: "nav.inventory", fallback: "Inventory" }],
  [/^\/lab-works$/, { key: "nav.labWorks", fallback: "Lab works" }],
  [/^\/medicines$/, { key: "nav.medicines", fallback: "Medicines" }],
  [/^\/staff$/, { key: "nav.staff", fallback: "Staff" }],
  [/^\/whatsapp\/inbox$/, { key: "nav.whatsappInbox", fallback: "WhatsApp inbox" }],
  [/^\/whatsapp$/, { key: "nav.whatsapp", fallback: "WhatsApp" }],
  [/^\/invoices\/[^/]+$/, { key: "invoices.detailTitle", fallback: "Invoice Details" }],
  [/^\/invoices$/, { key: "nav.invoices", fallback: "Invoices" }],
  [/^\/refunds$/, { key: "nav.refunds", fallback: "Refunds" }],
  [/^\/payments$/, { key: "nav.payments", fallback: "Payments" }],
  [/^\/expenses$/, { key: "nav.expenses", fallback: "Expenses" }],
  [/^\/treasury$/, { key: "nav.treasury", fallback: "Treasury" }],
  [/^\/reports$/, { key: "nav.reports", fallback: "Reports" }],
  [/^\/clinic-hours$/, { key: "nav.clinicHours", fallback: "Clinic Hours" }],
  [/^\/profile$/, { key: "nav.profile", fallback: "Profile" }],

  [/^\/admin\/login$/, { key: "platformAdmin.signIn", fallback: "Sign in" }],
  [/^\/admin\/clinics(\/[^/]+)?$/, { key: "platformAdmin.clinics", fallback: "Clinics" }],
  [/^\/admin\/users(\/[^/]+)?$/, { key: "platformAdmin.users", fallback: "Users" }],
  [/^\/admin\/audit-logs$/, { key: "platformAdmin.auditLogs", fallback: "Audit logs" }],
  [/^\/admin\/whatsapp(\/[^/]+)?$/, { key: "platformAdmin.whatsapp", fallback: "WhatsApp" }],
  [/^\/admin$/, { key: "platformAdmin.dashboard", fallback: "Dashboard" }],
];

/** `undefined` = route not handled here. */
export function resolvePageTitle(pathname: string): PageTitleEntry | undefined {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return PAGE_TITLES.find(([pattern]) => pattern.test(path))?.[1];
}
