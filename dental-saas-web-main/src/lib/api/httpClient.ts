import { apiEvents } from "./apiEvents";
import { PaginatedResult } from "@/types";
import { ApiError } from "./errors";
import { extractData, normalizePaginatedResponse } from "./normalizer";
import { tokenStorage } from "./token";
import { getStaticMessage } from "@/lib/i18n/staticMessage";
import { getApiLocale, setApiLocale as setApiLocaleState } from "./apiLocale";

export type QueryParams = Record<string, string | number | boolean | null | undefined>;

export interface RequestOptions extends Omit<RequestInit, "body"> {
    params?: QueryParams;
    skipAuth?: boolean;
}

const DEFAULT_BASE_URL = "http://127.0.0.1:8000/api/v1";

/**
 * php artisan serve on Windows is single-threaded. Parallel browser
 * requests queue at the server and show up as ~500ms each. Serialize
 * in development so each request is measured as its real work.
 */
const MAX_CONCURRENT_REQUESTS = process.env.NODE_ENV === "development" ? 1 : 6;
let activeRequests = 0;
const requestWaiters: Array<() => void> = [];

function acquireRequestSlot(): Promise<void> {
  if (activeRequests < MAX_CONCURRENT_REQUESTS) {
    activeRequests += 1;
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    requestWaiters.push(() => {
      activeRequests += 1;
      resolve();
    });
  });
}

function releaseRequestSlot(): void {
  activeRequests = Math.max(0, activeRequests - 1);
  const next = requestWaiters.shift();
  if (next) {
    next();
  }
}

function getBaseUrl(): string {
    const envUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
    if (envUrl && envUrl.trim().length > 0) {
        return envUrl.replace(/\/+$/, "");
    }
    return DEFAULT_BASE_URL;
}

function buildQueryString(params?: QueryParams): string {
    if (!params) return "";

    const searchParams = new URLSearchParams();

    Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== "") {
            searchParams.append(key, String(value));
        }
    });

    const queryString = searchParams.toString();
    return queryString ? `?${queryString}` : "";
}

export function setApiLocale(locale: string): void {
    setApiLocaleState(locale);
}

type HttpResponse<T> = {
    body: T;
    status: number;
};

async function request<T>(
    endpoint: string,
    options: RequestOptions & { body?: unknown } = {}
): Promise<HttpResponse<T>> {
    const { params, skipAuth = false, headers: customHeaders, body, ...fetchOptions } = options;

    const baseUrl = getBaseUrl();
    const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
    const url = `${baseUrl}${cleanEndpoint}${buildQueryString(params)}`;

    const headers: Record<string, string> = {
        Accept: "application/json",
        "Accept-Language": getApiLocale(),
        ...(customHeaders as Record<string, string>),
    };

    if (!skipAuth) {
        const token = tokenStorage.get();
        if (token) {
            headers["Authorization"] = `Bearer ${token}`;
        }
    }

    let serializedBody: BodyInit | undefined;
    if (body !== undefined) {
        if (body instanceof FormData) {
            serializedBody = body;
        } else {
            headers["Content-Type"] = "application/json";
            serializedBody = JSON.stringify(body);
        }
    }

    let response: Response;

    await acquireRequestSlot();
    try {
        response = await fetch(url, {
            ...fetchOptions,
            headers,
            body: serializedBody,
        });
    } catch {
        throw new ApiError(getStaticMessage("common.networkError"), 0);
    } finally {
        releaseRequestSlot();
    }

    let responseData: unknown;
    const contentType = response.headers.get("content-type");

    if (contentType && contentType.includes("application/json")) {
        try {
            responseData = await response.json();
        } catch {
            responseData = null;
        }
    }

    // Handle non-2xx HTTP responses
    if (!response.ok) {
        const errorObj = responseData as { message?: string; errors?: Record<string, string[]> } | null;
        const errorMessage =
            errorObj?.message
            || getStaticMessage("common.requestFailedStatus").replace(
                "{status}",
                String(response.status)
            );

        if (response.status === 401) {
            tokenStorage.triggerUnauthorized();
            throw new ApiError(errorMessage, 401, errorObj?.errors);
        }

        if (response.status === 403) {
            apiEvents.triggerForbidden(errorMessage);
            throw new ApiError(errorMessage, 403, errorObj?.errors);
        }

        throw new ApiError(errorMessage, response.status, errorObj?.errors, responseData);
    }

    return { body: responseData as T, status: response.status };
}

/**
 * Clean typed HTTP client for all API interactions
 */
export const apiClient = {
    /**
     * Perform a GET request and automatically extract data from { status: "success", data }
     */
    async get<T>(endpoint: string, params?: QueryParams, options?: RequestOptions): Promise<T> {
        const res = await request<unknown>(endpoint, {
            ...options,
            method: "GET",
            params,
        });
        return extractData<T>(res.body);
    },

    /**
     * Perform a GET request on paginated endpoints and normalize both Laravel pagination shapes to { items, meta }
     */
    async getPaginated<T>(
        endpoint: string,
        params?: QueryParams,
        options?: RequestOptions
    ): Promise<PaginatedResult<T>> {
        const res = await request<unknown>(endpoint, {
            ...options,
            method: "GET",
            params,
        });
        return normalizePaginatedResponse<T>(res.body);
    },

    /**
     * Perform a POST request
     */
    async post<T>(endpoint: string, body?: unknown, options?: RequestOptions): Promise<T> {
        const res = await request<unknown>(endpoint, {
            ...options,
            method: "POST",
            body,
        });
        return extractData<T>(res.body);
    },

    /**
     * POST that also returns the HTTP status. Medicine create uses 201 for a
     * new row and 200 when an inactive medicine is reactivated.
     */
    async postWithStatus<T>(
        endpoint: string,
        body?: unknown,
        options?: RequestOptions
    ): Promise<{ data: T; status: number }> {
        const res = await request<unknown>(endpoint, {
            ...options,
            method: "POST",
            body,
        });
        return { data: extractData<T>(res.body), status: res.status };
    },

    /**
     * Perform a PUT request
     */
    async put<T>(endpoint: string, body?: unknown, options?: RequestOptions): Promise<T> {
        const res = await request<unknown>(endpoint, {
            ...options,
            method: "PUT",
            body,
        });
        return extractData<T>(res.body);
    },

    /**
     * Perform a PATCH request
     */
    async patch<T>(endpoint: string, body?: unknown, options?: RequestOptions): Promise<T> {
        const res = await request<unknown>(endpoint, {
            ...options,
            method: "PATCH",
            body,
        });
        return extractData<T>(res.body);
    },

    /**
     * Perform a DELETE request
     */
    async delete<T>(endpoint: string, options?: RequestOptions): Promise<T> {
        const res = await request<unknown>(endpoint, {
            ...options,
            method: "DELETE",
        });
        return extractData<T>(res.body);
    },

    /**
     * Download a file. The filename comes from Content-Disposition, never from a caller-supplied path.
     */
    async download(endpoint: string): Promise<{ blob: Blob; filename: string }> {
        const baseUrl = getBaseUrl();
        const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
        const headers: Record<string, string> = {
            Accept: "*/*",
            "Accept-Language": getApiLocale(),
        };
        const token = tokenStorage.get();
        if (token) {
            headers.Authorization = `Bearer ${token}`;
        }

        await acquireRequestSlot();
        let response: Response;
        try {
            response = await fetch(`${baseUrl}${cleanEndpoint}`, { method: "GET", headers });
        } catch {
            throw new ApiError(getStaticMessage("common.networkError"), 0);
        } finally {
            releaseRequestSlot();
        }

        if (!response.ok) {
            let message = getStaticMessage("common.requestFailedStatus").replace("{status}", String(response.status));
            try {
                const payload = (await response.json()) as { message?: string };
                if (payload.message) message = payload.message;
            } catch {
                // The error body is not JSON.
            }
            throw new ApiError(message, response.status);
        }

        const disposition = response.headers.get("content-disposition") ?? "";
        const match = /filename="([^"]+)"/.exec(disposition);

        return {
            blob: await response.blob(),
            filename: match?.[1] || "download.xlsx",
        };
    },
};
