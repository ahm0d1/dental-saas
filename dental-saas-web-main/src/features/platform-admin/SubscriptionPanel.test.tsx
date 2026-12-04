import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { LocaleProvider } from "@/context/LocaleContext";
import { ToastProvider } from "@/context/ToastContext";
import { platformApi, PlatformApiError } from "./api";
import { SubscriptionPanel } from "./SubscriptionPanel";
import { todayDate } from "./subscriptions";
import { PlatformSubscription } from "./types";

vi.mock("@/components/common/ToothSpinner", () => ({ default: () => null }));

vi.mock("./api", () => ({
  platformApi: {
    subscriptions: vi.fn(),
    createSubscription: vi.fn(),
    updateSubscription: vi.fn(),
    markSubscriptionPaid: vi.fn(),
  },
  PlatformApiError: class PlatformApiError extends Error {
    status: number;
    errors?: Record<string, string[]>;

    constructor(message: string, status: number, errors?: Record<string, string[]>) {
      super(message);
      this.status = status;
      if (errors) this.errors = errors;
    }
  },
}));

function shift(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return todayDate(date);
}

function subscription(id: string, overrides: Partial<PlatformSubscription> = {}): PlatformSubscription {
  return {
    id,
    tenant_id: "clinic-1",
    plan_type: "basic",
    status: "active",
    start_date: `${shift(-10)}T00:00:00.000000Z`,
    end_date: `${shift(20)}T00:00:00.000000Z`,
    marked_paid_at: null,
    notes: null,
    created_at: null,
    updated_at: null,
    ...overrides,
  };
}

function page(items: PlatformSubscription[]) {
  return { items, meta: { current_page: 1, last_page: 1, per_page: 50, total: items.length } };
}

function renderPanel(activeUsers = 2) {
  localStorage.setItem("dental_app_locale", "en");
  return render(
    <LocaleProvider>
      <ToastProvider>
        <SubscriptionPanel clinicId="clinic-1" activeUsers={activeUsers} />
      </ToastProvider>
    </LocaleProvider>,
  );
}

beforeEach(() => {
  vi.mocked(platformApi.subscriptions).mockReset();
  vi.mocked(platformApi.createSubscription).mockReset();
  vi.mocked(platformApi.updateSubscription).mockReset();
  vi.mocked(platformApi.markSubscriptionPaid).mockReset();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("subscription panel", () => {
  it("creates the first subscription with both dates and reloads", async () => {
    vi.mocked(platformApi.subscriptions)
      .mockResolvedValueOnce(page([]))
      .mockResolvedValueOnce(page([subscription("sub-1", { plan_type: "solo" })]));
    vi.mocked(platformApi.createSubscription).mockResolvedValue(subscription("sub-1"));

    renderPanel();

    expect(await screen.findByText("No subscription yet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "New subscription" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Start date"), { target: { value: "2026-12-01" } });
    fireEvent.change(within(dialog).getByLabelText("End date"), { target: { value: "2027-11-30" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save subscription" }));

    expect(await screen.findByText("Subscription saved.")).toBeInTheDocument();
    expect(platformApi.createSubscription).toHaveBeenCalledWith("clinic-1", {
      plan_type: "solo",
      status: "active",
      start_date: "2026-12-01",
      end_date: "2027-11-30",
      notes: null,
    });
    expect(await screen.findByText("Solo (3 users)")).toBeInTheDocument();
    expect(platformApi.subscriptions).toHaveBeenCalledTimes(2);
  });

  it("shows the current plan, the user limit and earlier subscriptions", async () => {
    vi.mocked(platformApi.subscriptions).mockResolvedValue(page([
      subscription("current", { marked_paid_at: "2026-11-02T10:00:00Z", notes: "Paid cash" }),
      subscription("old", {
        plan_type: "solo",
        status: "expired",
        start_date: `${shift(-400)}T00:00:00.000000Z`,
        end_date: `${shift(-35)}T00:00:00.000000Z`,
      }),
    ]));

    renderPanel(7);

    expect(await screen.findByText("Basic (up to 6 users)")).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText(/7 \/ 6/)).toBeInTheDocument();
    expect(screen.getByText("Above the plan limit")).toBeInTheDocument();
    expect(screen.getByText(/Paid on/)).toBeInTheDocument();
    expect(screen.getByText("Paid cash")).toBeInTheDocument();
    expect(screen.getByText("Earlier subscriptions")).toBeInTheDocument();
    expect(screen.getByText("Expired")).toBeInTheDocument();
  });

  it("flags an ended period that is not marked expired yet", async () => {
    vi.mocked(platformApi.subscriptions).mockResolvedValue(page([
      subscription("ended", {
        start_date: `${shift(-60)}T00:00:00.000000Z`,
        end_date: `${shift(-1)}T00:00:00.000000Z`,
      }),
    ]));

    renderPanel();

    expect(await screen.findByText("Period ended")).toBeInTheDocument();
  });

  it("edits with both dates and keeps an older free-text plan selectable", async () => {
    vi.mocked(platformApi.subscriptions).mockResolvedValue(page([
      subscription("legacy", { plan_type: "Gold yearly" }),
    ]));
    vi.mocked(platformApi.updateSubscription).mockResolvedValue(subscription("legacy"));

    renderPanel();

    expect(await screen.findByText("Gold yearly")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit subscription" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Plan")).toHaveTextContent("Gold yearly");
    fireEvent.change(within(dialog).getByLabelText("End date"), { target: { value: shift(50) } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save subscription" }));

    await waitFor(() => expect(platformApi.updateSubscription).toHaveBeenCalledWith("legacy", {
      plan_type: "Gold yearly",
      status: "active",
      start_date: shift(-10),
      end_date: shift(50),
      notes: null,
    }));
  });

  it("shows 422 errors under the fields", async () => {
    vi.mocked(platformApi.subscriptions).mockResolvedValue(page([]));
    vi.mocked(platformApi.createSubscription).mockRejectedValue(new PlatformApiError("The given data was invalid.", 422, {
      end_date: ["The end date must be after the start date."],
    }));

    renderPanel();

    fireEvent.click(await screen.findByRole("button", { name: "New subscription" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Start date"), { target: { value: "2026-12-01" } });
    fireEvent.change(within(dialog).getByLabelText("End date"), { target: { value: "2026-12-02" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save subscription" }));

    expect(await within(dialog).findByText("The end date must be after the start date.")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("marks the current subscription as paid after confirmation", async () => {
    vi.mocked(platformApi.subscriptions).mockResolvedValue(page([subscription("current")]));
    vi.mocked(platformApi.markSubscriptionPaid).mockResolvedValue(subscription("current", { marked_paid_at: "2026-11-17T10:00:00Z" }));

    renderPanel();

    fireEvent.click(await screen.findByRole("button", { name: "Mark as paid" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Mark this subscription as paid?")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Mark as paid" }));

    expect(await screen.findByText("Payment recorded.")).toBeInTheDocument();
    expect(platformApi.markSubscriptionPaid).toHaveBeenCalledWith("current");
  });
});
