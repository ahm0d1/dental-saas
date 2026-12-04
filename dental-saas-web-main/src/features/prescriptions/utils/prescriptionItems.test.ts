import { describe, expect, it } from "vitest";
import { Medicine } from "@/types";
import {
  MAX_PRESCRIPTION_ITEMS,
  appendDraftItem,
  draftFromCustomName,
  draftFromMedicine,
  draftsFromPrescription,
  removeDraftItem,
  toPrescriptionItems,
  updateDraftItem,
} from "./prescriptionItems";

const amoxicillin: Medicine = {
  id: "med-1",
  name: "Amoxicillin",
  default_dose: "500 mg",
  default_frequency: "3 times a day",
  default_duration: "5 days",
  default_instructions: "After food",
  is_active: true,
};

describe("prescription item rows", () => {
  it("prefills a library medicine without changing that medicine", () => {
    const row = draftFromMedicine(amoxicillin, "row-1");
    expect(row).toEqual({
      key: "row-1",
      medicine_id: "med-1",
      name: "Amoxicillin",
      dose: "500 mg",
      frequency: "3 times a day",
      duration: "5 days",
      instructions: "After food",
    });
    expect(amoxicillin.default_dose).toBe("500 mg");
  });

  it("adds a custom name with no library id", () => {
    expect(draftFromCustomName("  شراب خاص  ", "row-2")).toMatchObject({
      key: "row-2",
      medicine_id: null,
      name: "شراب خاص",
      dose: "",
    });
  });

  it("appends and removes rows, and stops at 30", () => {
    const first = draftFromMedicine(amoxicillin, "a");
    const custom = draftFromCustomName("Ibuprofen", "b");
    const added = appendDraftItem([first], custom);
    expect(added?.map((item) => item.key)).toEqual(["a", "b"]);

    expect(removeDraftItem(added ?? [], "a").map((item) => item.name)).toEqual(["Ibuprofen"]);

    const full = Array.from({ length: MAX_PRESCRIPTION_ITEMS }, (_, index) =>
      draftFromCustomName(`Med ${index}`, `k-${index}`)
    );
    expect(appendDraftItem(full, draftFromCustomName("Extra", "extra"))).toBeNull();
  });

  it("keeps the library id when a row is edited and sends rows in order", () => {
    const row = draftFromMedicine(amoxicillin, "a");
    const edited = updateDraftItem([row], "a", { name: "Amoxicillin 250", dose: "" });
    expect(edited[0].medicine_id).toBe("med-1");
    expect(edited[0].name).toBe("Amoxicillin 250");

    const payload = toPrescriptionItems([
      ...edited,
      draftFromCustomName("Custom", "b"),
    ]);
    expect(payload.map((item) => item.name)).toEqual(["Amoxicillin 250", "Custom"]);
    expect(payload[0].dose).toBeNull();
    expect(payload[1].medicine_id).toBeNull();
  });

  it("orders saved items by sort_order when reopening a prescription", () => {
    const drafts = draftsFromPrescription([
      {
        id: "late",
        medicine_id: null,
        name: "Second",
        dose: null,
        frequency: null,
        duration: null,
        instructions: null,
        sort_order: 2,
      },
      {
        id: "early",
        medicine_id: "med-1",
        name: "First",
        dose: "500 mg",
        frequency: null,
        duration: null,
        instructions: null,
        sort_order: 0,
      },
    ]);
    expect(drafts.map((item) => item.name)).toEqual(["First", "Second"]);
  });
});
