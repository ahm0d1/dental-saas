"use client";

import { useAuth } from "@/context/AuthContext";
import { Tenant } from "@/types";

export interface TenantContextState {
  tenant: Tenant | null;
  tenantName: string;
  subdomain: string;
  isInactive: boolean;
  locale: "en" | "ar";
}

/**
 * Hook to access current tenant context and status.
 */
export function useTenant(): TenantContextState {
  const { user } = useAuth();
  const tenant = user?.tenant ?? null;

  return {
    tenant,
    tenantName: tenant?.name ?? "Clinic",
    subdomain: tenant?.subdomain ?? "",
    isInactive: tenant?.status === "inactive",
    locale: tenant?.locale ?? user?.locale ?? "en",
  };
}
