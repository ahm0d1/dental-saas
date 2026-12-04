"use client";

import { isModuleEnabled, type ClinicModule } from "@/lib/clinicModules";
import { useTenant } from "./useTenant";

/** False when the platform admin turned this module off for the signed-in user's clinic. */
export function useModuleEnabled(module: ClinicModule): boolean {
  const { tenant } = useTenant();
  return isModuleEnabled(tenant?.disabled_modules, module);
}
