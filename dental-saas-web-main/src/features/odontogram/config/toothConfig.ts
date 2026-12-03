export type ToothType =
  | "central_incisor"
  | "lateral_incisor"
  | "canine"
  | "premolar"
  | "molar"
  | "wisdom";

export type ToothArch = "upper" | "lower";

export type ToothQuadrant = "upper_right" | "upper_left" | "lower_right" | "lower_left";

export interface ToothVisualConfig {
  number: string;
  arch: ToothArch;
  quadrant: ToothQuadrant;
  type: ToothType;
  x: number;
  y: number;
  rotation: number;
  labelX: number;
  labelY: number;
  scale: number;
}

/** Reference layout proportions */
export const ODONTOGRAM_VIEWBOX = {
  width: 800,
  height: 680,
};

export const CHART_CENTER = { x: 400, y: 340 };

export const UPPER_RIGHT = ["18", "17", "16", "15", "14", "13", "12", "11"] as const;
export const UPPER_LEFT = ["21", "22", "23", "24", "25", "26", "27", "28"] as const;
export const LOWER_RIGHT = ["48", "47", "46", "45", "44", "43", "42", "41"] as const;
export const LOWER_LEFT = ["31", "32", "33", "34", "35", "36", "37", "38"] as const;

export const UPPER_ARCH_LTR = [...UPPER_RIGHT, ...UPPER_LEFT];
export const LOWER_ARCH_LTR = [...LOWER_RIGHT, ...LOWER_LEFT];
export const ALL_FDI_TEETH = [...UPPER_ARCH_LTR, ...LOWER_ARCH_LTR];

const TYPE_BY_POSITION: Record<string, ToothType> = {
  "1": "central_incisor",
  "2": "lateral_incisor",
  "3": "canine",
  "4": "premolar",
  "5": "premolar",
  "6": "molar",
  "7": "molar",
  "8": "wisdom",
};

const SCALE_BY_TYPE: Record<ToothType, number> = {
  central_incisor: 0.88,
  lateral_incisor: 0.82,
  canine: 0.9,
  premolar: 1,
  molar: 1.14,
  wisdom: 1.06,
};

const QUADRANT_BY_DIGIT: Record<string, ToothQuadrant> = {
  "1": "upper_right",
  "2": "upper_left",
  "3": "lower_left",
  "4": "lower_right",
};

export function getToothType(toothNumber: string): ToothType {
  return TYPE_BY_POSITION[toothNumber.charAt(1)] ?? "molar";
}

export function getToothQuadrant(toothNumber: string): ToothQuadrant {
  return QUADRANT_BY_DIGIT[toothNumber.charAt(0)] ?? "upper_right";
}

/** Upper jaw: occlusal row on top semicircle; labels outside (toward top). */
function placeUpperArch(numbers: readonly string[]): ToothVisualConfig[] {
  const cx = CHART_CENTER.x;
  const cy = 268;
  const rx = 292;
  const ry = 118;
  const startDeg = 178;
  const endDeg = 2;

  const start = (startDeg * Math.PI) / 180;
  const end = (endDeg * Math.PI) / 180;

  return numbers.map((number, index) => {
    const t = (index + 0.5) / numbers.length;
    const theta = start + t * (end - start);
    const thetaDeg = (theta * 180) / Math.PI;
    const x = cx + rx * Math.cos(theta);
    const y = cy - ry * Math.sin(theta);
    const rotation = 90 - thetaDeg;

    const vx = x - cx;
    const vy = y - cy;
    const len = Math.hypot(vx, vy) || 1;
    const toothType = getToothType(number);
    const labelOut = 36 + (toothType === "molar" || toothType === "wisdom" ? 4 : 0);

    return {
      number,
      arch: "upper",
      quadrant: getToothQuadrant(number),
      type: getToothType(number),
      x,
      y,
      rotation,
      labelX: x + (vx / len) * labelOut,
      labelY: y + (vy / len) * labelOut - 8,
      scale: SCALE_BY_TYPE[getToothType(number)],
    };
  });
}

/** Lower jaw: occlusal row on bottom semicircle; labels outside (toward bottom). */
function placeLowerArch(numbers: readonly string[]): ToothVisualConfig[] {
  const cx = CHART_CENTER.x;
  const cy = 412;
  const rx = 286;
  const ry = 112;
  const startDeg = 182;
  const endDeg = 358;

  const start = (startDeg * Math.PI) / 180;
  const end = (endDeg * Math.PI) / 180;

  return numbers.map((number, index) => {
    const t = (index + 0.5) / numbers.length;
    const theta = start + t * (end - start);
    const thetaDeg = (theta * 180) / Math.PI;
    const x = cx + rx * Math.cos(theta);
    const y = cy - ry * Math.sin(theta);
    const rotation = 90 - thetaDeg;

    const vx = x - cx;
    const vy = y - cy;
    const len = Math.hypot(vx, vy) || 1;
    const labelOut = 36;

    return {
      number,
      arch: "lower",
      quadrant: getToothQuadrant(number),
      type: getToothType(number),
      x,
      y,
      rotation,
      labelX: x + (vx / len) * labelOut,
      labelY: y + (vy / len) * labelOut + 10,
      scale: SCALE_BY_TYPE[getToothType(number)],
    };
  });
}

const upperTeeth = placeUpperArch(UPPER_ARCH_LTR);
const lowerTeeth = placeLowerArch(LOWER_ARCH_LTR);

export const TOOTH_CONFIG: Record<string, ToothVisualConfig> = Object.fromEntries(
  [...upperTeeth, ...lowerTeeth].map((tooth) => [tooth.number, tooth])
);

export const UPPER_TOOTH_CONFIGS = upperTeeth;
export const LOWER_TOOTH_CONFIGS = lowerTeeth;
