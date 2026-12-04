import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONTENT,
  DEFAULT_DATE_SLOT,
  DEFAULT_NAME_SLOT,
  buildTemplateFormData,
  formFromLayout,
  validateTemplateForm,
  type TemplateForm,
} from "./prescriptionTemplate";

function form(overrides: Partial<TemplateForm> = {}): TemplateForm {
  const base = formFromLayout(null);
  return {
    ...base,
    ...overrides,
    name: { ...base.name, ...overrides.name },
    date: { ...base.date, ...overrides.date },
  };
}

describe("validateTemplateForm", () => {
  it("accepts the defaults with both slots enabled", () => {
    const value = form({
      name: { enabled: true, ...DEFAULT_NAME_SLOT },
      date: { enabled: true, ...DEFAULT_DATE_SLOT },
    });
    expect(validateTemplateForm(value)).toEqual({});
  });

  it("reports content that runs past the letterhead on layout.width", () => {
    const errors = validateTemplateForm(form({ left: 70, width: 40 }));
    expect(errors["layout.width"]).toBeTruthy();
    expect(errors["layout.left"]).toBeUndefined();
  });

  it("reports an enabled slot that runs past the letterhead", () => {
    const errors = validateTemplateForm(
      form({ name: { enabled: true, top: 8, left: 70, width: 40 } }),
    );
    expect(errors["layout.name.width"]).toBeTruthy();
    expect(errors["layout.width"]).toBeUndefined();
  });

  it("ignores a disabled slot", () => {
    const errors = validateTemplateForm(
      form({ name: { enabled: false, top: 8, left: 70, width: 40 } }),
    );
    expect(errors["layout.name.width"]).toBeUndefined();
    expect(errors["layout.name.left"]).toBeUndefined();
    expect(errors["layout.name.top"]).toBeUndefined();
  });
});

describe("buildTemplateFormData", () => {
  it("sends method spoofing and only the enabled slots", () => {
    const body = buildTemplateFormData(
      form({
        name: { enabled: true, top: 8, left: 12, width: 40 },
        date: { enabled: false, top: 90, left: 90, width: 40 },
      }),
      null,
    );

    expect(body.get("_method")).toBe("PUT");
    expect(body.get("letterhead")).toBeNull();
    const layout = JSON.parse(String(body.get("layout"))) as Record<string, unknown>;
    expect(layout).toMatchObject({ top: DEFAULT_CONTENT.top, left: DEFAULT_CONTENT.left, width: DEFAULT_CONTENT.width, height: DEFAULT_CONTENT.height });
    expect(layout.name).toEqual({ top: 8, left: 12, width: 40 });
    expect(layout.date).toBeUndefined();
  });

  it("appends the letterhead only when a file is given", () => {
    const file = new File(["png"], "letterhead.png", { type: "image/png" });
    const body = buildTemplateFormData(form(), file);
    expect(body.get("letterhead")).toBe(file);
  });
});

describe("formFromLayout", () => {
  it("enables slots that were saved", () => {
    const value = formFromLayout({
      top: 12,
      left: 8,
      width: 70,
      height: 60,
      name: { top: 8, left: 12, width: 40 },
      date: { top: 8, left: 60, width: 30 },
    });
    expect(value.top).toBe(12);
    expect(value.name).toEqual({ enabled: true, top: 8, left: 12, width: 40 });
    expect(value.date).toEqual({ enabled: true, top: 8, left: 60, width: 30 });
  });

  it("disables an invalid slot and keeps the content box", () => {
    const value = formFromLayout({
      top: 10,
      left: 5,
      width: 80,
      height: 70,
      name: { top: 8, left: 70, width: 40 },
    });
    expect(value.top).toBe(10);
    expect(value.name.enabled).toBe(false);
    expect(value.name).toMatchObject(DEFAULT_NAME_SLOT);
  });

  it("falls back to defaults when the layout is null", () => {
    expect(formFromLayout(null)).toEqual({
      ...DEFAULT_CONTENT,
      name: { enabled: false, ...DEFAULT_NAME_SLOT },
      date: { enabled: false, ...DEFAULT_DATE_SLOT },
    });
  });
});
