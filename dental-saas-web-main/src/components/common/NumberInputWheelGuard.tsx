"use client";

import { useEffect } from "react";

/**
 * Stops the mouse wheel from changing a focused number field. The browser steps the value
 * when the wheel turns over a focused `<input type="number">`, so scrolling a form could
 * change an amount without anyone noticing. Blurring the field before the browser acts
 * keeps the value and lets the page scroll as usual.
 *
 * Fields that handle the wheel themselves (they call preventDefault) are left alone.
 */
export function NumberInputWheelGuard() {
  useEffect(() => {
    const onWheel = (event: WheelEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target;
      if (
        target instanceof HTMLInputElement &&
        target.type === "number" &&
        target === document.activeElement
      ) {
        target.blur();
      }
    };
    document.addEventListener("wheel", onWheel, { passive: true });
    return () => document.removeEventListener("wheel", onWheel);
  }, []);

  return null;
}
