import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/echo", () => ({ destroyEcho: vi.fn() }));

import { AuthProvider } from "./AuthContext";
import { tokenStorage } from "@/lib/api";

describe("AuthProvider", () => {
  it("clears the query cache when the session ends", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["clinic-working-hours"], { open: "09:00" });
    queryClient.setQueryData(["appointments", "list", {}], [{ id: "a-1" }]);

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <div />
        </AuthProvider>
      </QueryClientProvider>
    );

    // Same path as any 401 and as logout: the token handler runs handleUnauthorized.
    await waitFor(() => expect(queryClient.getQueryCache().getAll()).toHaveLength(2));
    act(() => tokenStorage.triggerUnauthorized());

    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    expect(push).toHaveBeenCalledWith("/signin");
  });
});
