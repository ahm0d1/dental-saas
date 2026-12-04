import { TreatmentScope } from "@/types";

export const ARCH_SCOPE_DETAILS = ["upper", "lower"] as const;
export const QUADRANT_SCOPE_DETAILS = ["UR", "UL", "LR", "LL"] as const;

export type ArchScopeDetail = (typeof ARCH_SCOPE_DETAILS)[number];
export type QuadrantScopeDetail = (typeof QUADRANT_SCOPE_DETAILS)[number];

export function scopeDetailLabelKey(scope: TreatmentScope, value: string): string {
  if (scope === "arch") return `treatments.scopeDetails.arch.${value}`;
  if (scope === "quadrant") return `treatments.scopeDetails.quadrant.${value}`;
  return value;
}

export function formatScopeDetailLabel(
  scope: TreatmentScope | undefined,
  value: string | null | undefined,
  t: (key: string, fallback: string) => string
): string {
  if (!value?.trim()) return "";
  const s = scope || "tooth";
  return t(scopeDetailLabelKey(s, value), value);
}
