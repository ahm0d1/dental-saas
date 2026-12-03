"use client";

import { useCan, useLocale } from "@/hooks";
import { parsePiasters } from "../money";
import { useTreasuryStatus } from "./useTreasuryStatus";

/**
 * Warns, never blocks, before cash goes out above what the drawer should hold now.
 * Only users with treasury history get it: for reception it would reveal the expected
 * cash of a blind count (and the API does not send them cash_on_hand).
 *
 * Returns a check: true to go on, false when the user cancels the warning.
 */
export function useCashOutCheck(active: boolean): (amount: string) => boolean {
  const { t, formatCurrency } = useLocale();
  const canSeeCash = useCan("treasury:history");
  const { data } = useTreasuryStatus(active && canSeeCash);
  const cashOnHand = canSeeCash ? data?.cash_on_hand ?? null : null;

  return (amount) => {
    const out = parsePiasters(amount);
    const onHand = cashOnHand === null ? null : parsePiasters(cashOnHand);
    if (out === null || onHand === null || cashOnHand === null || out <= onHand) return true;

    return window.confirm(
      t(
        "treasury.cashOutAboveDrawer",
        "This is more than the cash the drawer should hold now ({amount}). Record it anyway?",
      ).replace("{amount}", formatCurrency(cashOnHand, "EGP", { minimumFractionDigits: 2, maximumFractionDigits: 2 })),
    );
  };
}
