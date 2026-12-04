import { describe, expect, it } from "vitest";
import { queryKeys } from "@/lib/query/queryKeys";
import {
  buildWaitingPatientsQueryFilters,
  waitingPatientsQueryKeysForDoctor,
} from "./waitingPatientsQuery";

describe("waitingPatientsQuery", () => {
  it("builds checked-in and in-visit filters with today's lifecycle window", () => {
    const { checkedInFilters, inVisitFilters } = buildWaitingPatientsQueryFilters("doc-1");

    expect(checkedInFilters).toMatchObject({
      doctor_id: "doc-1",
      status: "checked_in",
      sort: "checked_in_at",
      per_page: 100,
    });
    expect(checkedInFilters.checked_in_from).toBeDefined();
    expect(checkedInFilters.checked_in_to).toBeDefined();
    expect(checkedInFilters).not.toHaveProperty("date_from");

    expect(inVisitFilters).toMatchObject({
      doctor_id: "doc-1",
      status: "in_progress",
      per_page: 100,
    });
    expect(inVisitFilters.started_from).toBe(checkedInFilters.checked_in_from);
    expect(inVisitFilters.started_to).toBe(checkedInFilters.checked_in_to);
  });

  it("maps doctor queues to filtered react-query keys", () => {
    const keys = waitingPatientsQueryKeysForDoctor("doc-9");
    const { checkedInFilters, inVisitFilters } = buildWaitingPatientsQueryFilters("doc-9");

    expect(keys.checkedIn).toEqual(
      queryKeys.waitingPatients.checkedInList("doc-9", checkedInFilters),
    );
    expect(keys.inVisit).toEqual(
      queryKeys.waitingPatients.inVisitList("doc-9", inVisitFilters),
    );
  });
});
