import { TreasuryStatus } from "./types";

/**
 * Dates the treasury page may offer.
 * Without treasury:history: today, the current business date, and pending counts.
 * The last closed day is included when it is already one of those, or when the user has treasury:history.
 */
export function offeredTreasuryDates(
  status: Pick<TreasuryStatus, "today" | "current_business_date" | "pending_count_dates" | "last_closed_date">,
  canViewHistory: boolean,
): string[] {
  const dates = [status.current_business_date, status.today, ...status.pending_count_dates];
  if (status.last_closed_date && (canViewHistory || dates.includes(status.last_closed_date))) {
    dates.push(status.last_closed_date);
  }

  const unique: string[] = [];
  for (const date of dates) {
    if (date && !unique.includes(date)) unique.push(date);
  }
  return unique;
}
