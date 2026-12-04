import { ALL_PAYMENT_METHODS, ExpenseCategory, PaymentMethod } from "@/types";

export interface TreasuryPerson {
  id: string;
  name: string;
}

export interface TreasuryWorkingHours {
  is_open: boolean;
  open: string;
  close: string;
}

export interface PendingHandover {
  id: string;
  handed_by: TreasuryPerson;
  handed_at: string;
}

export interface TreasuryStatus {
  today: string;
  current_business_date: string;
  last_closed_date: string | null;
  timezone: string;
  working_hours_today: TreasuryWorkingHours;
  auto_close_at: string | null;
  reception_close_from: string | null;
  pending_count_dates: string[];
  pending_handover: PendingHandover | null;
  /** Last receiver of the current day's drawer; null until a hand-over is received. */
  drawer_holder?: TreasuryPerson | null;
  /** Cash the drawer should hold now; only sent to users with treasury history. */
  cash_on_hand?: string;
  unreviewed_dates?: string[];
}

export type TreasuryDayStatus = "open" | "closed";

export interface TreasuryCashTotals {
  payments: string;
  refunds: string;
  expenses: string;
  movements_in: string;
  movements_out: string;
  expected: string;
}

export type MethodAmounts = Record<PaymentMethod, string>;

export interface TreasuryClosing {
  expected_cash?: string;
  auto_closed: boolean;
  closed_by: TreasuryPerson | null;
  closed_at: string;
  counted_cash: string | null;
  difference?: string | null;
  /** Difference of whoever counted, since the last hand-over (the whole day without one). */
  count_expected_cash?: string | null;
  count_difference?: string | null;
  notes: string | null;
  counted_by: TreasuryPerson | null;
  counted_at: string | null;
  needs_review?: boolean;
  reviewed_by?: TreasuryPerson | null;
  reviewed_at?: string | null;
  review_note?: string | null;
}

export type TreasuryTransactionKind = "payment" | "refund" | "expense" | "movement";

export interface TreasuryTransaction {
  kind: TreasuryTransactionKind;
  id: string;
  direction: "in" | "out";
  amount: string;
  method: string | null;
  subtype: string | null;
  occurred_at: string;
  description: string | null;
  user: TreasuryPerson | null;
  invoice_id?: string | null;
  patient_name?: string | null;
  deduct_amount?: string | null;
  deduct_reason?: string | null;
}

export interface TreasuryDeletedTransaction extends TreasuryTransaction {
  deleted_at: string;
  deleted_by: TreasuryPerson | null;
}

export interface TreasuryEarlierClosing {
  opening_cash: string;
  expected_cash: string;
  auto_closed: boolean;
  closed_by: TreasuryPerson | null;
  closed_at: string;
  counted_cash: string | null;
  difference: string | null;
  notes: string | null;
  counted_by: TreasuryPerson | null;
  counted_at: string | null;
  reviewed_by: TreasuryPerson | null;
  reviewed_at: string | null;
  review_note: string | null;
  reopened_by: TreasuryPerson | null;
  reopened_at: string;
}

export interface TreasuryUserTotals {
  user: TreasuryPerson | null;
  payments: MethodAmounts;
  deductions: string;
  refunds: MethodAmounts;
  expenses: MethodAmounts;
  movements_in: string;
  movements_out: string;
  cash_net: string;
}

export type DrawerPeriodEnd = "handover" | "day_close" | "open";

export interface TreasuryDrawerPeriod {
  holder: TreasuryPerson | null;
  from: string | null;
  to: string | null;
  ends_with: DrawerPeriodEnd;
  opening: string;
  expected: string;
  counted: string | null;
  difference: string | null;
}

export interface TreasuryDayReport {
  business_date: string;
  status: TreasuryDayStatus;
  blind: boolean;
  opening_cash?: string;
  cash?: TreasuryCashTotals;
  by_method?: {
    payments: MethodAmounts;
    refunds: MethodAmounts;
    expenses: MethodAmounts;
  };
  expenses_by_category?: Record<ExpenseCategory, string>;
  movements_by_type?: Record<CashMovementType, string>;
  deductions?: string;
  closing: TreasuryClosing | null;
  transactions: TreasuryTransaction[];
  deleted_transactions?: TreasuryDeletedTransaction[];
  earlier_closings?: TreasuryEarlierClosing[];
  handovers?: TreasuryHandover[];
  by_user?: TreasuryUserTotals[];
  periods?: TreasuryDrawerPeriod[];
}

export type HandoverStatus = "pending" | "received";

export interface TreasuryHandover {
  id: string;
  business_date: string;
  status: HandoverStatus;
  handed_by: TreasuryPerson | null;
  handed_at: string;
  received_by?: TreasuryPerson | null;
  received_at?: string | null;
  expected_cash?: string;
  handed_cash?: string;
  handover_difference?: string;
  notes?: string | null;
  received_expected?: string | null;
  received_cash?: string | null;
  receive_difference?: string | null;
  received_notes?: string | null;
  needs_review?: boolean;
  reviewed_by?: TreasuryPerson | null;
  reviewed_at?: string | null;
  review_note?: string | null;
}

export interface HandoverCountPayload {
  counted_cash: string;
  notes?: string;
}

export type CashMovementType = "cash_in" | "owner_withdrawal" | "bank_deposit" | "cash_out";

export interface CashMovement {
  id: string;
  business_date: string;
  type: CashMovementType;
  direction: "in" | "out";
  amount: string;
  notes: string | null;
  created_by: TreasuryPerson | null;
  created_at: string;
}

export interface CreateCashMovementPayload {
  type: CashMovementType;
  amount: string;
  notes?: string;
}

export interface CloseTreasuryDayPayload {
  counted_cash?: string;
  notes?: string;
}

export interface CountTreasuryDayPayload {
  counted_cash: string;
  notes?: string;
}

export interface TreasuryHistoryDay {
  business_date: string;
  status: TreasuryDayStatus;
  auto_closed: boolean;
  opening_cash: string;
  cash_in: string;
  cash_out: string;
  expected_cash: string;
  counted_cash: string | null;
  difference: string | null;
  count_expected_cash?: string | null;
  count_difference?: string | null;
  counted_by: TreasuryPerson | null;
}

export interface TreasuryHistoryTotals {
  payments: MethodAmounts;
  refunds: MethodAmounts;
  expenses: MethodAmounts;
  movements_in: string;
  movements_out: string;
  deductions: string;
  difference: string;
}

export interface TreasuryHistoryReport {
  days: TreasuryHistoryDay[];
  totals: TreasuryHistoryTotals;
}

export const CASH_MOVEMENT_TYPES: readonly CashMovementType[] = [
  "cash_in",
  "owner_withdrawal",
  "bank_deposit",
  "cash_out",
];

export const NOTES_REQUIRED_MOVEMENT_TYPES: readonly CashMovementType[] = ["cash_in", "cash_out"];

export const PAYMENT_METHODS: readonly PaymentMethod[] = ALL_PAYMENT_METHODS;

export const EXPENSE_CATEGORIES: readonly ExpenseCategory[] = [
  "electricity",
  "internet",
  "rent",
  "water",
  "salary",
  "lab",
  "other",
];
