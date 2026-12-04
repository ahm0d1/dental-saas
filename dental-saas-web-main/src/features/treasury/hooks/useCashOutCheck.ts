"use client";

import type React from "react";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useCan, useLocale } from "@/hooks";
import { parsePiasters } from "../money";
import { useTreasuryStatus } from "./useTreasuryStatus";

/**
 * Warns, never blocks, before cash goes out above what the drawer should hold now.
 * Only users with treasury history get it: for reception it would reveal the expected
 * cash of a blind count (and the API does not send them cash_on_hand).
 *
 * Returns a check (resolves true to go on, false when the user cancels the warning)
 * and the dialog the caller renders.
 */
export function useCashOutCheck(active: boolean): {
  check: (amount: string) => Promise<boolean>;
  dialog: React.ReactNode;
} {
  const { t, formatCurrency } = useLocale();
  const canSeeCash = useCan("treasury:history");
  const { data } = useTreasuryStatus(active && canSeeCash);
  const cashOnHand = canSeeCash ? data?.cash_on_hand ?? null : null;
  const { confirm, dialog } = useConfirm();

  const check = async (amount: string) => {
    const out = parsePiasters(amount);
    const onHand = cashOnHand === null ? null : parsePiasters(cashOnHand);
    if (out === null || onHand === null || cashOnHand === null || out <= onHand) return true;

    return confirm({
      title: t(
        "treasury.cashOutAboveDrawer",
        "This is more than the cash the drawer should hold now ({amount}). Record it anyway?",
      ).replace("{amount}", formatCurrency(cashOnHand, "EGP", { minimumFractionDigits: 2, maximumFractionDigits: 2 })),
      confirmLabel: t("treasury.recordAnyway", "Record anyway"),
      tone: "primary",
    });
  };

  return { check, dialog };
}
