import React, { useEffect, useRef } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NumberInputWheelGuard } from "./NumberInputWheelGuard";

function OwnWheelInput() {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => event.preventDefault();
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, []);
  return <input ref={ref} type="number" aria-label="own" />;
}

describe("NumberInputWheelGuard", () => {
  afterEach(cleanup);

  it("blurs a focused number field when the wheel turns over it", () => {
    render(
      <>
        <NumberInputWheelGuard />
        <input type="number" aria-label="amount" defaultValue="100" />
      </>,
    );
    const input = screen.getByLabelText("amount") as HTMLInputElement;
    input.focus();
    fireEvent.wheel(input, { deltaY: -100 });
    expect(document.activeElement).not.toBe(input);
    expect(input.value).toBe("100");
  });

  it("leaves text fields and unfocused number fields alone", () => {
    render(
      <>
        <NumberInputWheelGuard />
        <input type="text" aria-label="name" />
        <input type="number" aria-label="amount" />
      </>,
    );
    const text = screen.getByLabelText("name");
    text.focus();
    fireEvent.wheel(screen.getByLabelText("amount"), { deltaY: -100 });
    fireEvent.wheel(text, { deltaY: -100 });
    expect(document.activeElement).toBe(text);
  });

  it("leaves number fields that handle the wheel themselves", () => {
    render(
      <>
        <NumberInputWheelGuard />
        <OwnWheelInput />
      </>,
    );
    const input = screen.getByLabelText("own");
    input.focus();
    fireEvent.wheel(input, { deltaY: -100 });
    expect(document.activeElement).toBe(input);
  });
});
