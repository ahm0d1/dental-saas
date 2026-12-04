import { describe, expect, it } from "vitest";
import { serviceCatalogListParams } from "./serviceCatalogQuery";

describe("serviceCatalogListParams", () => {
  it("requests active clinical services only for doctor treatment picker", () => {
    expect(serviceCatalogListParams("clinical")).toEqual({
      kind: "clinical",
      active: true,
      paginate: "false",
    });
  });

  it("requests visit services separately for booking", () => {
    expect(serviceCatalogListParams("visit")).toEqual({
      kind: "visit",
      active: true,
      paginate: "false",
    });
  });
});
