import { PlatformSubscription } from "./types";

/** Plans sold today. User limits are shown for information; the owner enforces them by hand for now. */
export const subscriptionPlans = [
  { key: "solo", users: 3 },
  { key: "basic", users: 6 },
  { key: "advanced", users: 15 },
] as const;

export const subscriptionStatuses = ["trial", "active", "expired"] as const;

export function planUserLimit(plan: string): number | null {
  return subscriptionPlans.find((item) => item.key === plan)?.users ?? null;
}

export function isKnownPlan(plan: string): boolean {
  return planUserLimit(plan) !== null;
}

/** Date casts arrive as ISO timestamps at midnight UTC; date inputs and comparisons use Y-m-d. */
export function dateOnly(value: string | null | undefined): string {
  return value ? value.slice(0, 10) : "";
}

export function todayDate(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/** The subscription covering today, otherwise the newest one (the API lists newest first). */
export function currentSubscription(items: PlatformSubscription[], today: string): PlatformSubscription | null {
  return items.find((item) => dateOnly(item.start_date) <= today && today <= dateOnly(item.end_date)) ?? items[0] ?? null;
}

export function subscriptionEnded(item: PlatformSubscription, today: string): boolean {
  return dateOnly(item.end_date) < today;
}
