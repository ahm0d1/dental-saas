/**
 * Parse user-typed money values (supports comma thousands separators).
 */
export function parseMoneyInput(raw: string): number | null {
  const trimmed = raw.trim().replace(/,/g, "");
  if (trimmed === "" || trimmed === ".") {
    return null;
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  return parsed;
}

/** Snap to two decimal places for payment amounts. */
export function snapMoneyAmount(value: number | string): number {
  const n = typeof value === "string" ? parseMoneyInput(value) : value;
  if (n === null || !Number.isFinite(n)) {
    return 0;
  }
  return Math.round(n * 100) / 100;
}
