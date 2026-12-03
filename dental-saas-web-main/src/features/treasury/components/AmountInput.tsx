"use client";

import React from "react";
import { sanitizeMoneyInput } from "../money";

interface AmountInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

/** Keys a number field accepts that are not money: exponent and signs. */
const BLOCKED_KEYS = new Set(["e", "E", "+", "-"]);

/**
 * Money field as a number input: digits and up to two decimals only. No spinner arrows
 * and no mouse-wheel changes, so an amount is never changed by accident.
 */
export function AmountInput({ label, value, onChange, disabled = false }: AmountInputProps) {
  return (
    <input
      type="number"
      aria-label={label}
      inputMode="decimal"
      min={0}
      step="0.01"
      autoComplete="off"
      dir="ltr"
      value={value}
      onKeyDown={(event) => {
        if (BLOCKED_KEYS.has(event.key)) event.preventDefault();
      }}
      onWheel={(event) => event.currentTarget.blur()}
      onChange={(event) => onChange(sanitizeMoneyInput(event.target.value))}
      disabled={disabled}
      className="w-full px-3 py-2 border border-gray-300 rounded-md bg-white text-gray-900 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none dark:bg-gray-800 dark:border-gray-700 dark:text-white"
    />
  );
}
