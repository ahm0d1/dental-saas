import React, { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  MedicalHistoryInput,
  medicalHistoryCollapsedSummary,
  serializeMedicalHistory,
} from "./MedicalHistoryInput";

vi.mock("@/hooks", () => ({
  useLocale: () => ({
    t: (_key: string, fallback: string) => fallback,
  }),
}));

function Harness() {
  const [allergies, setAllergies] = useState<string[]>([]);
  const [selectedConditions, setSelectedConditions] = useState<string[]>([]);
  const [hasOther, setHasOther] = useState(false);
  const [otherText, setOtherText] = useState("");

  return (
    <MedicalHistoryInput
      allergies={allergies}
      onChangeAllergies={setAllergies}
      selectedConditions={selectedConditions}
      onChangeSelectedConditions={setSelectedConditions}
      hasOtherCondition={hasOther}
      onChangeHasOtherCondition={setHasOther}
      otherConditionText={otherText}
      onChangeOtherConditionText={setOtherText}
    />
  );
}

afterEach(() => cleanup());

describe("MedicalHistoryInput", () => {
  it("shows allergy chips and custom input without extra selection", () => {
    render(<Harness />);
    expect(screen.getByPlaceholderText(/Add other allergy/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Penicillin" })).toBeInTheDocument();
  });

  it("serializes empty, predefined, and custom allergies", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    expect(serializeMedicalHistory([], [], false, "")).toEqual({
      allergies: [],
      chronic_conditions: [],
    });

    await user.click(screen.getByRole("button", { name: "Penicillin" }));
    await user.type(screen.getByPlaceholderText(/Add other allergy/i), "Pollen{enter}");

    expect(
      serializeMedicalHistory(
        ["Penicillin", "Pollen"],
        [],
        false,
        ""
      )
    ).toEqual({
      allergies: ["Penicillin", "Pollen"],
      chronic_conditions: [],
    });
  });

  it("uses neutral collapsed summary when nothing selected", () => {
    const summary = medicalHistoryCollapsedSummary([], [], false, "", (_k, fb) => fb);
    expect(summary).toBe("No allergies or conditions recorded");
  });

  it("reveals other condition text input", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Other Condition" }));
    expect(screen.getByPlaceholderText(/Specify other condition/i)).toBeInTheDocument();
  });
});
