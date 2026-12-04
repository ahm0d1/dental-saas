import type { OdontogramToothState } from "@/types";

export interface OdontogramStateSwatch {
  fill: string;
  stroke: string;
  labelKey: string;
}

/** Server-derived odontogram tooth states only — do not compute locally. */
export const ODONTOGRAM_STATE_VISUALS: Record<OdontogramToothState, OdontogramStateSwatch> = {
  none: { fill: "#F8FAFC", stroke: "#CBD5E1", labelKey: "none" },
  planned: { fill: "#DBEAFE", stroke: "#2563EB", labelKey: "planned" },
  in_progress: { fill: "#FEF3C7", stroke: "#D97706", labelKey: "in_progress" },
  done: { fill: "#DCFCE7", stroke: "#16A34A", labelKey: "done" },
};

export function odontogramStateSwatch(state: OdontogramToothState | undefined): OdontogramStateSwatch {
  if (!state || state === "none") {
    return ODONTOGRAM_STATE_VISUALS.none;
  }
  return ODONTOGRAM_STATE_VISUALS[state];
}
