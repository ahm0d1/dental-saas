import { describe, expect, it } from "vitest";
import { filterNavItemByRole, sidebarNavCategories } from "./sidebarNavigation";

function treasuryItem() {
  for (const category of sidebarNavCategories) {
    const item = category.items.find((entry) => entry.path === "/treasury");
    if (item) return item;
  }
  throw new Error("Treasury nav item is missing");
}

describe("treasury sidebar item", () => {
  const item = treasuryItem();

  it("hides the treasury item from a doctor", () => {
    expect(filterNavItemByRole(item, "doctor", {})).toBe(false);
  });

  it("shows the treasury item to a receptionist and an owner", () => {
    expect(filterNavItemByRole(item, "receptionist", {})).toBe(true);
    expect(filterNavItemByRole(item, "owner", {})).toBe(true);
  });
});

describe("module sidebar items", () => {
  const item = treasuryItem();

  it("hides an item whose module the clinic does not have, even from the owner", () => {
    expect(filterNavItemByRole(item, "owner", {}, ["treasury"])).toBe(false);
    expect(filterNavItemByRole(item, "owner", {}, ["inventory"])).toBe(true);
    expect(filterNavItemByRole(item, "owner", {}, [])).toBe(true);
  });
});
