import { describe, expect, it } from "vitest";
import { contentClassName, layoutPanels, preferredWidthFromClassName } from "./layout";

describe("layoutPanels", () => {
  it("anchors the first panel to the screen edge and places the next one inward", () => {
    const placed = layoutPanels(
      [
        { id: "main", preferredWidth: 560 },
        { id: "quick-add", preferredWidth: 440 },
      ],
      1440
    );

    expect(placed.map((panel) => panel.mode)).toEqual(["side", "side"]);
    expect(placed[0]).toMatchObject({ id: "main", width: 560, insetInlineEnd: 16 });
    expect(placed[1]).toMatchObject({ id: "quick-add", width: 440, insetInlineEnd: 592 });
  });

  it("shrinks panels so a deep stack still fits", () => {
    const placed = layoutPanels(
      [
        { id: "a", preferredWidth: 560 },
        { id: "b", preferredWidth: 560 },
        { id: "c", preferredWidth: 560 },
      ],
      1280
    );

    expect(placed.every((panel) => panel.mode === "side")).toBe(true);
    const end = placed[placed.length - 1].insetInlineEnd + placed[placed.length - 1].width;
    expect(placed[0].insetInlineEnd).toBe(16);
    expect(end).toBeLessThanOrEqual(1280 - 16);
    expect(placed[2].insetInlineEnd).toBeGreaterThan(placed[1].insetInlineEnd);
  });

  it("stacks full-screen on narrow viewports and keeps every panel in order", () => {
    const placed = layoutPanels(
      [
        { id: "main", preferredWidth: 560 },
        { id: "patient", preferredWidth: 640 },
      ],
      800
    );

    expect(placed).toEqual([
      { id: "main", width: 800, insetInlineEnd: 0, mode: "stack" },
      { id: "patient", width: 800, insetInlineEnd: 0, mode: "stack" },
    ]);
  });

  it("stacks when side-by-side panels would become too narrow", () => {
    const placed = layoutPanels(
      [
        { id: "a", preferredWidth: 480 },
        { id: "b", preferredWidth: 480 },
        { id: "c", preferredWidth: 480 },
        { id: "d", preferredWidth: 480 },
        { id: "e", preferredWidth: 480 },
      ],
      1100
    );

    expect(placed.every((panel) => panel.mode === "stack")).toBe(true);
  });

  it("reads a preferred width from modal size classes", () => {
    expect(preferredWidthFromClassName("max-w-xl overflow-hidden p-0")).toBe(576);
    expect(preferredWidthFromClassName("max-w-[920px] p-6")).toBe(920);
    expect(preferredWidthFromClassName("p-6", 440)).toBe(440);
    expect(contentClassName("flex max-h-[90vh] max-w-xl overflow-hidden p-0")).toBe("flex p-0");
  });
});
