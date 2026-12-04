export type Dentition = "permanent" | "primary";

export const PERMANENT_TOOTH_GROUPS = [
  {
    id: "q1",
    labelKey: "odontogram.q1",
    fallback: "Q1 (Upper Right)",
    numbers: ["11", "12", "13", "14", "15", "16", "17", "18"],
  },
  {
    id: "q2",
    labelKey: "odontogram.q2",
    fallback: "Q2 (Upper Left)",
    numbers: ["21", "22", "23", "24", "25", "26", "27", "28"],
  },
  {
    id: "q3",
    labelKey: "odontogram.q3",
    fallback: "Q3 (Lower Left)",
    numbers: ["31", "32", "33", "34", "35", "36", "37", "38"],
  },
  {
    id: "q4",
    labelKey: "odontogram.q4",
    fallback: "Q4 (Lower Right)",
    numbers: ["41", "42", "43", "44", "45", "46", "47", "48"],
  },
] as const;

export const PRIMARY_TOOTH_GROUPS = [
  {
    id: "q5",
    labelKey: "odontogram.q5",
    fallback: "Primary upper right (51–55)",
    numbers: ["51", "52", "53", "54", "55"],
  },
  {
    id: "q6",
    labelKey: "odontogram.q6",
    fallback: "Primary upper left (61–65)",
    numbers: ["61", "62", "63", "64", "65"],
  },
  {
    id: "q7",
    labelKey: "odontogram.q7",
    fallback: "Primary lower left (71–75)",
    numbers: ["71", "72", "73", "74", "75"],
  },
  {
    id: "q8",
    labelKey: "odontogram.q8",
    fallback: "Primary lower right (81–85)",
    numbers: ["81", "82", "83", "84", "85"],
  },
] as const;

export const PERMANENT_TEETH = PERMANENT_TOOTH_GROUPS.flatMap((group) => group.numbers);
export const PRIMARY_TEETH = PRIMARY_TOOTH_GROUPS.flatMap((group) => group.numbers);

/** Primary FDI numbers use quadrants 5–8. */
export function isPrimaryTooth(toothNumber: string | number): boolean {
  const digit = String(toothNumber).trim().charAt(0);
  return digit === "5" || digit === "6" || digit === "7" || digit === "8";
}

/**
 * Chart shown until the doctor picks one.
 * A patient younger than 13 opens on the primary chart. Unknown age stays permanent.
 */
export function defaultDentition(age: number | null | undefined): Dentition {
  if (typeof age === "number" && Number.isFinite(age) && age < 13) return "primary";
  return "permanent";
}
