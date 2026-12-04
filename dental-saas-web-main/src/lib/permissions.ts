import { UserRole } from "@/types";

export type PermissionAction =
  // Patients
  | "patient:view"
  | "patient:create"
  | "patient:edit"
  | "patient:delete"
  | "patient:viewMedicalHistory"
  // Appointments
  | "appointment:view"
  | "appointment:create"
  | "appointment:edit"
  | "appointment:delete"
  // Waitlist — owner baseline; other roles stay off until the owner grants them
  | "waitlist:view"
  | "waitlist:manage"
  // Tooth Records
  | "toothRecord:view"
  | "toothRecord:create"
  // Treatments (catalog templates)
  | "treatment:view"
  | "treatment:create"
  | "treatment:edit"
  | "treatment:delete"
  | "treatment:toggleActive"
  | "treatment:change_price"
  // Invoices
  | "invoice:view"
  | "invoice:edit"
  | "invoice:delete"
  | "invoice:refund"
  | "invoiceItem:void"
  | "invoiceItem:repriceDone"
  // Payments
  | "payment:view"
  | "payment:create"
  | "payment:edit"
  | "payment:delete"
  | "payment:deduct"
  // Expenses
  | "expense:view"
  | "expense:create"
  // Treasury
  | "treasury:view"
  | "treasury:close"
  | "treasury:history"
  | "treasury:reopen"
  | "treasury:review"
  | "cashMovement:create"
  | "cashMovement:withdraw"
  // Inventory
  | "inventory:view"
  | "inventory:create"
  | "inventory:edit"
  | "inventory:delete"
  | "inventory:restore"
  | "inventory:transact"
  | "inventory:alerts"
  // Staff
  | "staff:view"
  | "staff:create"
  | "staff:edit"
  | "staff:toggleActive"
  // Dashboard & clinic settings
  | "dashboard:financials"
  | "clinic:branding"
  // Reports & Audit Logs
  | "reports:view"
  | "auditLog:view"
  // External labs
  | "lab:view"
  | "lab:create"
  | "lab:edit"
  | "lab:delete"
  | "labWork:view"
  | "labWork:create"
  | "labWork:edit"
  | "labWork:markReceived"
  | "labWork:cancel"
  // Prescriptions
  | "prescription:view"
  | "prescription:write"
  | "medicine:manage";

/**
 * Static role-to-permission matrix mirroring Laravel policies & route definitions.
 * Role-gated UI is for UX convenience only; real authorization is enforced by backend API.
 */
const ROLE_PERMISSIONS: Record<UserRole, Record<PermissionAction, boolean>> = {
  owner: {
    "patient:view": true,
    "patient:create": true,
    "patient:edit": true,
    "patient:delete": true,
    "patient:viewMedicalHistory": true,

    "appointment:view": true,
    "appointment:create": true,
    "appointment:edit": true,
    "appointment:delete": true,

    "waitlist:view": true,
    "waitlist:manage": true,

    "toothRecord:view": true,
    "toothRecord:create": true,

    "treatment:view": true,
    "treatment:create": true,
    "treatment:edit": true,
    "treatment:delete": true,
    "treatment:toggleActive": true,
    "treatment:change_price": true,

    "invoice:view": true,
    "invoice:edit": true,
    "invoice:delete": true,
    "invoice:refund": true,
    "invoiceItem:void": true,
    "invoiceItem:repriceDone": true,

    "payment:view": true,
    "payment:create": true,
    "payment:edit": false,
    "payment:delete": false,
    "payment:deduct": true,

    "expense:view": true,
    "expense:create": true,

    "treasury:view": true,
    "treasury:close": true,
    "treasury:history": true,
    "treasury:reopen": true,
    "treasury:review": true,
    "cashMovement:create": true,
    "cashMovement:withdraw": true,

    "inventory:view": true,
    "inventory:create": true,
    "inventory:edit": true,
    "inventory:delete": true,
    "inventory:restore": true,
    "inventory:transact": true,
    "inventory:alerts": true,

    "staff:view": true,
    "staff:create": true,
    "staff:edit": true,
    "staff:toggleActive": true,

    "dashboard:financials": true,
    "clinic:branding": true,

    "reports:view": true,
    "auditLog:view": true,

    "lab:view": true,
    "lab:create": true,
    "lab:edit": true,
    "lab:delete": true,
    "labWork:view": true,
    "labWork:create": true,
    "labWork:edit": true,
    "labWork:markReceived": true,
    "labWork:cancel": true,

    "prescription:view": true,
    "prescription:write": true,
    "medicine:manage": true,
  },

  doctor: {
    "patient:view": true,
    "patient:create": true,
    "patient:edit": true,
    "patient:delete": false, // Delete patient is owner-only per route middleware
    "patient:viewMedicalHistory": true,

    "appointment:view": true,
    "appointment:create": true,
    "appointment:edit": true,
    "appointment:delete": true,

    "waitlist:view": false,
    "waitlist:manage": false,

    "toothRecord:view": true,
    "toothRecord:create": true,

    "treatment:view": true,
    "treatment:create": true,
    "treatment:edit": true,
    "treatment:delete": false,
    "treatment:toggleActive": true,
    "treatment:change_price": true,

    "invoice:view": true,
    "invoice:edit": true,
    "invoice:delete": false,
    "invoice:refund": true,
    "invoiceItem:void": false,
    "invoiceItem:repriceDone": false,

    "payment:view": true,
    "payment:create": true,
    "payment:edit": false,
    "payment:delete": false,
    "payment:deduct": false,

    "expense:view": false,
    "expense:create": false,

    "treasury:view": false,
    "treasury:close": false,
    "treasury:history": false,
    "treasury:reopen": false,
    "treasury:review": false,
    "cashMovement:create": false,
    "cashMovement:withdraw": false,

    "inventory:view": true,
    "inventory:create": false,
    "inventory:edit": false,
    "inventory:delete": false,
    "inventory:restore": false,
    "inventory:transact": true,
    "inventory:alerts": false,

    "staff:view": false,
    "staff:create": false,
    "staff:edit": false,
    "staff:toggleActive": false,

    "dashboard:financials": false,
    "clinic:branding": false,

    "reports:view": false,
    "auditLog:view": false,

    "lab:view": true,
    "lab:create": false,
    "lab:edit": false,
    "lab:delete": false,
    "labWork:view": true,
    "labWork:create": true,
    "labWork:edit": true,
    "labWork:markReceived": true,
    "labWork:cancel": false,

    "prescription:view": true,
    "prescription:write": true,
    "medicine:manage": true,
  },

  receptionist: {
    "patient:view": true,
    "patient:create": true,
    "patient:edit": true,
    "patient:delete": false, // Route locks patient delete to owner
    "patient:viewMedicalHistory": false, // Medical history hidden from receptionist

    "appointment:view": true,
    "appointment:create": true,
    "appointment:edit": true,
    "appointment:delete": true,

    "waitlist:view": false,
    "waitlist:manage": false,

    "toothRecord:view": true,
    "toothRecord:create": false, // Only doctors & owners create tooth records

    "treatment:view": true,
    "treatment:create": true,
    "treatment:edit": true,
    "treatment:delete": false, // Delete treatment template is owner only
    "treatment:toggleActive": true,
    "treatment:change_price": false,

    "invoice:view": true,
    "invoice:edit": true,
    "invoice:delete": false, // Delete invoice is owner only
    "invoice:refund": false,
    "invoiceItem:void": false,
    "invoiceItem:repriceDone": false,

    "payment:view": true,
    "payment:create": true,
    "payment:edit": false,
    "payment:delete": false,
    "payment:deduct": false,

    "expense:view": true,
    "expense:create": false,

    "treasury:view": true,
    "treasury:close": true,
    "treasury:history": false,
    "treasury:reopen": false,
    "treasury:review": false,
    "cashMovement:create": true,
    "cashMovement:withdraw": false,

    "inventory:view": true,
    "inventory:create": false,
    "inventory:edit": false,
    "inventory:delete": false,
    "inventory:restore": false,
    "inventory:transact": true, // Receptionist can record stock in/out transactions
    "inventory:alerts": true,

    "staff:view": false,
    "staff:create": false,
    "staff:edit": false,
    "staff:toggleActive": false,

    "dashboard:financials": false,
    "clinic:branding": false,

    "reports:view": false,
    "auditLog:view": false,

    "lab:view": true,
    "lab:create": true,
    "lab:edit": true,
    "lab:delete": true,
    "labWork:view": true,
    "labWork:create": true,
    "labWork:edit": true,
    "labWork:markReceived": true,
    "labWork:cancel": false,

    "prescription:view": true,
    "prescription:write": false,
    "medicine:manage": false,
  },
};

/**
 * Checks whether a given role is allowed to perform an action.
 */
export function hasPermission(
  role: UserRole | undefined | null,
  action: PermissionAction,
  granted?: Record<string, boolean> | null,
): boolean {
  if (granted && Object.prototype.hasOwnProperty.call(granted, action)) {
    return granted[action] === true;
  }
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.[action] ?? false;
}

/** Dashboard inventory alerts (low stock + expiry) — uses granted clinic permissions. */
export function canViewInventoryAlerts(
  role: UserRole | undefined | null,
  granted?: Record<string, boolean> | null,
): boolean {
  return hasPermission(role, "inventory:alerts", granted);
}

/** Dashboard invoice/revenue/outstanding metrics and financial analytics API calls. */
export function canViewDashboardFinancials(
  role: UserRole | undefined | null,
  granted?: Record<string, boolean> | null,
): boolean {
  return hasPermission(role, "dashboard:financials", granted);
}
