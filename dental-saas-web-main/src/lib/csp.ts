/**
 * Content-Security-Policy for every HTML page, built per request in src/proxy.ts.
 *
 * Scripts need the request nonce (Next.js adds it to its own scripts), so an
 * injected inline <script> cannot run and read the auth token from storage.
 * Styles stay 'unsafe-inline': React style props and chart/calendar libraries
 * write inline styles, and a style nonce would disable 'unsafe-inline'.
 */

const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";
const PUSHER_HOSTS = "wss://*.pusher.com https://*.pusher.com";

function originOf(url: string | undefined): string | null {
  if (!url?.trim()) return null;
  try {
    return new URL(url.trim()).origin;
  } catch {
    return null;
  }
}

export function buildCsp(
  nonce: string,
  isDev: boolean = process.env.NODE_ENV === "development",
  isHttps: boolean = true,
): string {
  const apiOrigin =
    originOf(process.env.NEXT_PUBLIC_API_BASE_URL) ?? originOf(process.env.NEXT_PUBLIC_API_URL) ?? "http://127.0.0.1:8000";

  // Uploaded images (x-rays, prescriptions, avatars, letterheads) are served by
  // the API host itself, so apiOrigin below is all they need.
  const connect = ["'self'", apiOrigin, PUSHER_HOSTS];
  if (isDev) {
    const reverbHost = process.env.NEXT_PUBLIC_REVERB_HOST || "127.0.0.1";
    const reverbPort = process.env.NEXT_PUBLIC_REVERB_PORT || "8080";
    connect.push(`ws://${reverbHost}:${reverbPort}`, "ws://localhost:*", "ws://127.0.0.1:*");
  }

  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' ${TURNSTILE_ORIGIN}${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${apiOrigin}`,
    "font-src 'self' data:",
    `connect-src ${connect.join(" ")}`,
    `frame-src ${TURNSTILE_ORIGIN}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ];
  // Only once the page is actually served over https. On a plain-http preview the
  // browser would rewrite every asset to https:// and fail to load the app.
  if (!isDev && isHttps) directives.push("upgrade-insecure-requests");

  return directives.join("; ");
}
