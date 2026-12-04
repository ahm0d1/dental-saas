/**
 * Standard backend response envelopes and pagination types
 */

export interface PaginationMeta {
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
  from?: number | null;
  to?: number | null;
  path?: string;
}

export interface PaginatedResult<T> {
  items: T[];
  meta: PaginationMeta;
}

/**
 * Direct response from Patients, Appointments, Tooth Records, Inventory endpoints:
 * { status: "success", message?: string, data: { items: T[], meta: PaginationMeta } }
 */
export interface RawPaginatedItemsEnvelope<T> {
  status: "success";
  message?: string;
  data: {
    items: T[];
    meta: PaginationMeta;
  };
}

/**
 * Direct response from Services and Invoices endpoints (Laravel Resource::collection):
 * { status: "success", message?: string, data: { data: T[], meta: PaginationMeta, links?: Record<string, string | null> } }
 */
export interface RawPaginatedDataEnvelope<T> {
  status: "success";
  message?: string;
  data: {
    data: T[];
    meta: PaginationMeta;
    links?: Record<string, string | null>;
  };
}

/**
 * Standard success response envelope for single resources or plain lists
 */
export interface ApiSuccessResponse<T> {
  status: "success";
  message?: string;
  data: T;
}

/**
 * Standard error response envelope
 */
export interface ApiErrorResponse {
  status: "error";
  message: string;
  errors?: Record<string, string[]>;
}

export type ValidationErrorMap = Record<string, string[]>;

/**
 * Generic API envelope union
 */
export type ApiEnvelope<T> =
  | ApiSuccessResponse<T>
  | RawPaginatedItemsEnvelope<T>
  | RawPaginatedDataEnvelope<T>
  | ApiErrorResponse;
