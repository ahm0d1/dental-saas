"use client";

import React from "react";
import { parseMoneyInput, snapMoneyAmount } from "../utils/moneyInput";

export interface MoneyAmountInputProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  required?: boolean;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
}

export const MoneyAmountInput: React.FC<MoneyAmountInputProps> = ({
  value,
  onChange,
  min = 0,
  required,
  placeholder,
  className,
  ariaLabel,
}) => {
  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value;
    if (raw === "") {
      onChange(min > 0 ? min : 0);
      return;
    }
    const parsed = parseMoneyInput(raw);
    if (parsed === null) {
      return;
    }
    onChange(Math.max(min, snapMoneyAmount(parsed)));
  };

  const handleBlur = () => {
    onChange(Math.max(min, snapMoneyAmount(value)));
  };

  const displayValue = value === 0 && !required ? "" : String(value);

  return (
    <input
      type="text"
      inputMode="decimal"
      dir="ltr"
      required={required}
      min={min}
      placeholder={placeholder}
      value={displayValue}
      onChange={handleChange}
      onBlur={handleBlur}
      className={className}
      aria-valuemin={min}
      aria-label={ariaLabel}
    />
  );
};
