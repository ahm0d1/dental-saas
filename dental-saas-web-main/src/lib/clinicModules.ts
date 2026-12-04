/** Modules the platform admin can turn off for one clinic (tenant.disabled_modules from the API). */
export const CLINIC_MODULES = [
  "inventory",
  "prescriptions",
  "labs",
  "waitlist",
  "treasury",
  "online_booking",
  "whatsapp",
] as const;

export type ClinicModule = (typeof CLINIC_MODULES)[number];

/** Clinic pages that belong to a module; their sub-pages count too. */
const MODULE_PATHS: ReadonlyArray<readonly [string, ClinicModule]> = [
  ["/inventory", "inventory"],
  ["/medicines", "prescriptions"],
  ["/lab-works", "labs"],
  ["/waitlist", "waitlist"],
  ["/treasury", "treasury"],
  ["/booking-requests", "online_booking"],
  ["/whatsapp", "whatsapp"],
];

export function isModuleEnabled(disabled: readonly string[] | null | undefined, module: ClinicModule): boolean {
  return !(disabled ?? []).includes(module);
}

export function moduleForPath(pathname: string | null | undefined): ClinicModule | null {
  if (!pathname) return null;
  for (const [prefix, module] of MODULE_PATHS) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return module;
  }
  return null;
}
