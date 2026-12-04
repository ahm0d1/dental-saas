"use client";

import React from "react";
import { useTenant } from "@/hooks/useTenant";
import { useLocale } from "@/context/LocaleContext";
import { AlertIcon } from "@/icons";

/**
 * Banner displayed at top of application layout if tenant account status is inactive.
 */
export const TenantStatusBanner: React.FC = () => {
  const { isInactive, tenantName } = useTenant();
  const { t } = useLocale();

  if (!isInactive) return null;

  return (
    <div className="bg-amber-500 text-white px-4 py-2 text-center text-sm font-medium shadow-sm flex items-center justify-center gap-2 print:hidden">
      <AlertIcon className="w-5 h-5 text-white shrink-0" />
      <span>
        {t(
          "common.tenantInactiveBanner",
          "Clinic account ({tenantName}) is currently inactive. API actions may be restricted. Please contact support."
        ).replace("{tenantName}", tenantName || "")}
      </span>
    </div>
  );
};
