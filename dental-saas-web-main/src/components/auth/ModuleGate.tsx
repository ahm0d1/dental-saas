"use client";

import { usePathname } from "next/navigation";
import React from "react";
import { useLocale, useTenant } from "@/hooks";
import { isModuleEnabled, moduleForPath } from "@/lib/clinicModules";

/** A page of a module the clinic does not have, opened by its link, shows a short note instead. */
export function ModuleGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { tenant } = useTenant();
  const { t } = useLocale();
  const pageModule = moduleForPath(pathname);

  if (pageModule && tenant && !isModuleEnabled(tenant.disabled_modules, pageModule)) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-6 text-center text-sm text-gray-600 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300">
        {t("common.moduleUnavailable", "This feature isn't part of your clinic's subscription.")}
      </div>
    );
  }

  return <>{children}</>;
}
