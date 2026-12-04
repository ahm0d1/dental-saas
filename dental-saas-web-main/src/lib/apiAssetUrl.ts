/** API origin without the `/api/v1` suffix (e.g. http://127.0.0.1:8000). */
export function getApiOrigin(): string {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || "http://127.0.0.1:8000/api/v1";
  return base.replace(/\/api\/v1\/?$/i, "");
}

/** Turn API-relative asset paths into absolute URLs the browser can load. */
export function resolveApiAssetUrl(assetUrl: string | null | undefined): string | null {
  if (!assetUrl?.trim()) {
    return null;
  }

  const trimmed = assetUrl.trim();
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }

  const path = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return `${getApiOrigin()}${path}`;
}
