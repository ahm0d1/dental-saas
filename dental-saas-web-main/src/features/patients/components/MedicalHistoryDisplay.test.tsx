import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MedicalHistoryDisplay } from "./MedicalHistoryDisplay";

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
  }),
}));

afterEach(() => cleanup());

describe("MedicalHistoryDisplay", () => {
  it("shows muted empty allergies message", () => {
    render(<MedicalHistoryDisplay medicalHistory={{ allergies: [], chronic_conditions: [] }} />);
    expect(screen.getByText("No allergies recorded")).toBeInTheDocument();
    expect(screen.queryByText("Penicillin")).not.toBeInTheDocument();
  });

  it("shows allergy chips when list is non-empty", () => {
    render(
      <MedicalHistoryDisplay
        medicalHistory={{ allergies: ["Penicillin"], chronic_conditions: [] }}
      />
    );
    expect(screen.getByText("Penicillin")).toBeInTheDocument();
    expect(screen.queryByText("No allergies recorded")).not.toBeInTheDocument();
  });
});
