import type { InputHTMLAttributes, KeyboardEvent } from "react";

export function blockWholeUnitMoneyKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
  if (event.key === "." || event.key === "," || event.key === "e" || event.key === "E" || event.key === "+" || event.key === "-") {
    event.preventDefault();
  }
}

export function parseWholeUnitAmount(raw: string): number {
  if (raw === "" || raw === undefined) {
    return 0;
  }
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed)) {
    return 0;
  }
  return Math.max(0, parsed);
}

export function toWholeUnitAmount(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.trunc(value));
}

export const wholeUnitMoneyInputProps: Pick<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "min" | "step" | "inputMode" | "onKeyDown"
> = {
  type: "number",
  min: 0,
  step: 1,
  inputMode: "numeric",
  onKeyDown: blockWholeUnitMoneyKeyDown,
};
