import React, { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { TreatmentTemplate } from "@/types";
import { ServiceSelect } from "./ServiceSelect";

const { listActive } = vi.hoisted(() => ({ listActive: vi.fn() }));

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback?: string) => fallback ?? _key,
    locale: "en" as const,
    formatCurrency: (value: number) => `EGP ${value}`,
  }),
  useToast: () => ({ toast: { success: vi.fn(), error: vi.fn() } }),
}));

vi.mock("@/features/treatments/api/treatmentsApi", () => ({
  treatmentTemplatesApi: { listActive, createTemplate: vi.fn() },
}));

function service(id: string, name: string, isDefault = false): TreatmentTemplate {
  return {
    id,
    name_ar: name,
    name_en: name,
    category: "visit",
    scope: "full_mouth",
    default_price: 200,
    estimated_duration_minutes: 30,
    is_active: true,
    is_booking_default: isDefault,
  };
}

const consultation = service("svc-consult", "Consultation");
const followUp = service("svc-follow", "Follow-up", true);

function Harness({
  initialValue = "",
  autoSelectDefault,
  onChange,
}: {
  initialValue?: string;
  autoSelectDefault?: boolean;
  onChange: (id: string) => void;
}) {
  const [value, setValue] = useState(initialValue);
  return (
    <ServiceSelect
      kind="visit"
      value={value}
      autoSelectDefault={autoSelectDefault}
      onChange={(id) => {
        setValue(id);
        onChange(id);
      }}
    />
  );
}

function renderHarness(props: React.ComponentProps<typeof Harness>) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Harness {...props} />
    </QueryClientProvider>
  );
}

describe("ServiceSelect booking default", () => {
  afterEach(() => {
    cleanup();
    listActive.mockReset();
  });

  it("selects the clinic's booking default for a new booking", async () => {
    listActive.mockResolvedValue([consultation, followUp]);
    const onChange = vi.fn();
    renderHarness({ autoSelectDefault: true, onChange });

    await waitFor(() => expect(onChange).toHaveBeenCalledWith("svc-follow"));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("does not select anything without autoSelectDefault", async () => {
    listActive.mockResolvedValue([consultation, followUp]);
    const onChange = vi.fn();
    renderHarness({ onChange });

    await waitFor(() => expect(listActive).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps a service that is already chosen", async () => {
    listActive.mockResolvedValue([consultation, followUp]);
    const onChange = vi.fn();
    renderHarness({ initialValue: "svc-consult", autoSelectDefault: true, onChange });

    await waitFor(() => expect(listActive).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("does not pick the default again after the user clears the field", async () => {
    listActive.mockResolvedValue([consultation, followUp]);
    const onChange = vi.fn();
    renderHarness({ autoSelectDefault: true, onChange });

    await waitFor(() => expect(onChange).toHaveBeenCalledWith("svc-follow"));
    fireEvent.click(screen.getByTitle("Clear"));

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(onChange).toHaveBeenLastCalledWith("");
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("leaves the field empty when the clinic has no booking default", async () => {
    listActive.mockResolvedValue([consultation]);
    const onChange = vi.fn();
    renderHarness({ autoSelectDefault: true, onChange });

    await waitFor(() => expect(listActive).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(onChange).not.toHaveBeenCalled();
  });
});
