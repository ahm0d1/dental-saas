/** Expense breakdown keys shown in dashboard donuts (excludes legacy `components` from API). */
export const EXPENSE_BREAKDOWN_CHART_KEYS = [
  "electricity",
  "internet",
  "rent",
  "water",
  "salary",
  "lab",
  "other",
] as const;

export type ExpenseBreakdownChartKey = (typeof EXPENSE_BREAKDOWN_CHART_KEYS)[number];

export type ExpenseBreakdownLike = Partial<Record<ExpenseBreakdownChartKey | "components", number>>;

export function expenseBreakdownChartSeries(data: ExpenseBreakdownLike): number[] {
  return EXPENSE_BREAKDOWN_CHART_KEYS.map((key) => data[key] ?? 0);
}

export function expenseBreakdownChartTotal(data: ExpenseBreakdownLike): number {
  return expenseBreakdownChartSeries(data).reduce((sum, value) => sum + value, 0);
}

export const EXPENSE_BREAKDOWN_CHART_COLORS = [
  "#f59e0b",
  "#06b6d4",
  "#8b5cf6",
  "#3b82f6",
  "#10b981",
  "#f43f5e",
  "#6b7280",
];
