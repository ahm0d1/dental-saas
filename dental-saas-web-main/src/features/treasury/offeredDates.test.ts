import { describe, expect, it } from "vitest";
import { offeredTreasuryDates } from "./offeredDates";

const status = {
  today: "2026-11-06",
  current_business_date: "2026-11-07",
  pending_count_dates: ["2026-11-04", "2026-11-06"],
  last_closed_date: "2026-11-05",
};

describe("offeredTreasuryDates", () => {
  it("offers today, the current day, and pending counts without history", () => {
    expect(offeredTreasuryDates(status, false)).toEqual(["2026-11-07", "2026-11-06", "2026-11-04"]);
  });

  it("offers the last closed day when the user has treasury history", () => {
    expect(offeredTreasuryDates(status, true)).toEqual([
      "2026-11-07",
      "2026-11-06",
      "2026-11-04",
      "2026-11-05",
    ]);
  });

  it("keeps the last closed day without history when it is already offered", () => {
    expect(
      offeredTreasuryDates(
        {
          today: "2026-11-06",
          current_business_date: "2026-11-07",
          pending_count_dates: ["2026-11-04"],
          last_closed_date: "2026-11-06",
        },
        false,
      ),
    ).toEqual(["2026-11-07", "2026-11-06", "2026-11-04"]);
  });

  it("omits a null last closed day", () => {
    expect(
      offeredTreasuryDates(
        {
          today: "2026-11-06",
          current_business_date: "2026-11-06",
          pending_count_dates: [],
          last_closed_date: null,
        },
        true,
      ),
    ).toEqual(["2026-11-06"]);
  });
});
