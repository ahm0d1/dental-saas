import { ToothCondition, ToothTreatmentStatus } from "@/types";

/** Reference chart: white default, periwinkle for filled/selected, slate outline */
export const CHART_OUTLINE = "#5B6F8E";
export const CHART_FILL_DEFAULT = "#FFFFFF";
export const CHART_FILL_HIGHLIGHT = "#8BA3DC";
export const CHART_LABEL = "#7B8FA8";
export const CHART_LABEL_HOVER = "#0f172a";
export const CHART_LABEL_ACTIVE = "#0f172a";

export interface ToothVisualState {
  fill: string;
  stroke: string;
  strokeWidth: number;
  strokeDasharray?: string;
  opacity: number;
  grooveOpacity: number;
  overlay: "none" | "decay" | "root_canal" | "crown" | "impacted" | "extraction" | "missing";
}

const HEALTHY: ToothVisualState = {
  fill: CHART_FILL_DEFAULT,
  stroke: CHART_OUTLINE,
  strokeWidth: 1.35,
  opacity: 1,
  grooveOpacity: 0.55,
  overlay: "none",
};

export const TOOTH_CONDITION_VISUALS: Record<ToothCondition, ToothVisualState> = {
  healthy: HEALTHY,
  filled: {
    fill: CHART_FILL_HIGHLIGHT,
    stroke: CHART_OUTLINE,
    strokeWidth: 1.35,
    opacity: 1,
    grooveOpacity: 0.45,
    overlay: "none",
  },
  decayed: {
    fill: "#FFF5F5",
    stroke: "#E11D48",
    strokeWidth: 1.5,
    opacity: 1,
    grooveOpacity: 0.5,
    overlay: "decay",
  },
  root_canal: {
    fill: "#FFFBEB",
    stroke: "#D97706",
    strokeWidth: 1.45,
    opacity: 1,
    grooveOpacity: 0.5,
    overlay: "root_canal",
  },
  crown: {
    fill: "#F5F3FF",
    stroke: "#7C3AED",
    strokeWidth: 1.55,
    opacity: 1,
    grooveOpacity: 0.45,
    overlay: "crown",
  },
  impacted: {
    fill: "#EEF2FF",
    stroke: "#6366F1",
    strokeWidth: 1.45,
    opacity: 0.85,
    grooveOpacity: 0.4,
    overlay: "impacted",
  },
  needs_extraction: {
    fill: "#FFF7ED",
    stroke: "#EA580C",
    strokeWidth: 1.55,
    opacity: 1,
    grooveOpacity: 0.45,
    overlay: "extraction",
  },
  missing: {
    fill: "#F3F4F6",
    stroke: "#9CA3AF",
    strokeWidth: 1.25,
    opacity: 0.5,
    grooveOpacity: 0.25,
    overlay: "missing",
  },
};

export const LEGEND_SWATCHES: Array<{
  condition: ToothCondition;
  swatch: string;
  stroke: string;
}> = [
  { condition: "healthy", swatch: CHART_FILL_DEFAULT, stroke: CHART_OUTLINE },
  { condition: "decayed", swatch: "#FECACA", stroke: "#E11D48" },
  { condition: "filled", swatch: CHART_FILL_HIGHLIGHT, stroke: CHART_OUTLINE },
  { condition: "root_canal", swatch: "#FDE68A", stroke: "#D97706" },
  { condition: "crown", swatch: "#E9D5FF", stroke: "#7C3AED" },
  { condition: "impacted", swatch: "#C7D2FE", stroke: "#6366F1" },
  { condition: "needs_extraction", swatch: "#FDBA74", stroke: "#EA580C" },
  { condition: "missing", swatch: "#E5E7EB", stroke: "#9CA3AF" },
];

export function getToothVisualState(
  condition?: ToothCondition | null,
  selected = false
): ToothVisualState {
  const hasRecord = Boolean(condition && condition !== "healthy");
  const base =
    condition && condition !== "healthy"
      ? TOOTH_CONDITION_VISUALS[condition] ?? HEALTHY
      : HEALTHY;

  if (selected) {
    return {
      ...base,
      fill: hasRecord ? base.fill : CHART_FILL_HIGHLIGHT,
      stroke: CHART_OUTLINE,
      strokeWidth: 1.35,
      strokeDasharray: "4 3",
      opacity: Math.max(base.opacity, 0.92),
    };
  }

  return base;
}

export function describeToothAria(
  toothNumber: string,
  anatomicalName: string,
  condition?: ToothCondition | null,
  treatmentStatus?: ToothTreatmentStatus | null
): string {
  const conditionLabel = condition ? condition.replace(/_/g, " ") : "healthy, unrecorded";
  const statusLabel = treatmentStatus ? `, treatment ${treatmentStatus.replace(/_/g, " ")}` : "";
  return `Tooth ${toothNumber}, ${anatomicalName}, ${conditionLabel}${statusLabel}`;
}
