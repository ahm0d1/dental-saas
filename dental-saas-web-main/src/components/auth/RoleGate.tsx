"use client";

import React from "react";
import { useAuth } from "@/context/AuthContext";
import { hasPermission, PermissionAction } from "@/lib/permissions";
import { UserRole } from "@/types";

interface RoleGateProps {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
  permission?: PermissionAction;
  fallback?: React.ReactNode;
}

/**
 * Gate component that conditionally renders UI elements based on user role or permission.
 * Role-gating is for UX convenience only; API policies enforce real security.
 */
export const RoleGate: React.FC<RoleGateProps> = ({
  children,
  allowedRoles,
  permission,
  fallback = null,
}) => {
  const { user } = useAuth();
  const role = user?.role;

  if (!role) return <>{fallback}</>;

  if (permission && !hasPermission(role, permission, user?.permissions)) {
    return <>{fallback}</>;
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    return <>{fallback}</>;
  }

  return <>{children}</>;
};
