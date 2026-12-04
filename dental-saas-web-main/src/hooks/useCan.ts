"use client";

import { useAuth } from "@/context/AuthContext";
import {
  canViewDashboardFinancials,
  canViewInventoryAlerts,
  hasPermission,
  PermissionAction,
} from "@/lib/permissions";

/**
 * Hook to check if current logged-in user has permission for a specific action,
 * or returns an object map of helper boolean functions.
 */
export function useCan(action?: PermissionAction): boolean {
  const { user } = useAuth();
  if (!action) return false;
  return hasPermission(user?.role, action, user?.permissions);
}

/**
 * Convenience hook that returns permission flags for common UI checks.
 */
export function usePermissions() {
  const { user } = useAuth();
  const role = user?.role;
  const granted = user?.permissions;

  return {
    canViewMedicalHistory: hasPermission(role, "patient:viewMedicalHistory", granted),
    canDeletePatient: hasPermission(role, "patient:delete", granted),

    canCreateToothRecord: hasPermission(role, "toothRecord:create", granted),

    canChangePrice: hasPermission(role, "treatment:change_price", granted),
    canDeleteInvoice: hasPermission(role, "invoice:delete", granted),
    canRefundInvoice: hasPermission(role, "invoice:refund", granted),

    canCreatePayment: hasPermission(role, "payment:create", granted),
    canManagePayment: hasPermission(role, "payment:edit", granted),

    canManageInventory: hasPermission(role, "inventory:create", granted),
    canTransactInventory: hasPermission(role, "inventory:transact", granted),
    canRestoreInventory: hasPermission(role, "inventory:restore", granted),
    canViewInventoryAlerts: canViewInventoryAlerts(role, granted),
    canViewDashboardFinancials: canViewDashboardFinancials(role, granted),
    canViewExpenses: hasPermission(role, "expense:view", granted),
    canCreateExpense: hasPermission(role, "expense:create", granted),
    canViewTreasury: hasPermission(role, "treasury:view", granted),
    canCloseTreasury: hasPermission(role, "treasury:close", granted),
    canViewTreasuryHistory: hasPermission(role, "treasury:history", granted),
    canReopenTreasury: hasPermission(role, "treasury:reopen", granted),
    canCreateCashMovement: hasPermission(role, "cashMovement:create", granted),

    canManageStaff: hasPermission(role, "staff:create", granted),
    canViewReports: hasPermission(role, "reports:view", granted),

    check: (action: PermissionAction) => hasPermission(role, action, granted),
  };
}
