import { PaginatedResult, PaginationMeta } from "@/types";

/**
 * Normalizes backend paginated responses into a unified { items, meta } shape.
 * Handles both:
 * 1. App\Traits\ApiResponse::paginatedResponse -> data.items + data.meta
 * 2. Laravel JsonResource::collection -> data.data + data.meta (or root data + meta)
 */
export function normalizePaginatedResponse<T>(response: unknown): PaginatedResult<T> {
  const fallbackMeta: PaginationMeta = {
    current_page: 1,
    last_page: 1,
    per_page: 15,
    total: 0,
  };

  if (!response || typeof response !== "object") {
    return { items: [], meta: fallbackMeta };
  }

  const res = response as Record<string, unknown>;
  const rootData = res.data ?? res;

  if (rootData && typeof rootData === "object") {
    const dataObj = rootData as Record<string, unknown>;

    // Case 1: data.items + data.meta (Patients, Appointments, ToothRecords, Inventory)
    if (Array.isArray(dataObj.items)) {
      return {
        items: dataObj.items as T[],
        meta: (dataObj.meta as PaginationMeta) || fallbackMeta,
      };
    }

    // Case 2: data.data + data.meta (Services, Invoices with JsonResource::collection)
    if (Array.isArray(dataObj.data)) {
      return {
        items: dataObj.data as T[],
        meta: (dataObj.meta as PaginationMeta) || fallbackMeta,
      };
    }
  }

  // Case 3: Root items array
  if (Array.isArray(res.items)) {
    return {
      items: res.items as T[],
      meta: (res.meta as PaginationMeta) || fallbackMeta,
    };
  }

  // Case 4: Plain array returned in data
  if (Array.isArray(rootData)) {
    return {
      items: rootData as T[],
      meta: {
        ...fallbackMeta,
        total: rootData.length,
      },
    };
  }

  return { items: [], meta: fallbackMeta };
}

/**
 * Unwraps data from the standard { status: "success", data: T } envelope
 */
export function extractData<T>(response: unknown): T {
  if (response && typeof response === "object" && "data" in response) {
    return (response as { data: T }).data;
  }
  return response as T;
}
