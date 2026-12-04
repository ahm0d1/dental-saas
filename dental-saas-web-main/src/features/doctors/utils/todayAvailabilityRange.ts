export function todayAvailabilityRangeIso(): { date_from: string; date_to: string } {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  return { date_from: start.toISOString(), date_to: end.toISOString() };
}
