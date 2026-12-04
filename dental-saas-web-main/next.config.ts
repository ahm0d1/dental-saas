import path from "path";
import { fileURLToPath } from "url";
import type { NextConfig } from "next";

const filename = fileURLToPath(import.meta.url);
const dirname = path.dirname(filename);

// Content-Security-Policy is set per request (with a nonce) in src/proxy.ts.
const securityHeaders = [
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Browsers only honour HSTS over https; no includeSubDomains until every subdomain has TLS.
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  // The app never needs these device features (clipboard stays allowed).
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()",
  },
];

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    cpus: 1,
    // Every page is dynamic (nonce CSP), so keep visited pages in the client router cache
    // for 30s: going back to one is instant. Data still comes fresh from React Query.
    staleTimes: { dynamic: 30 },
  },
  output: "standalone",
  async rewrites() {
    const api = process.env.API_PROXY_URL || "http://127.0.0.1:8000";
    return [{ source: "/api/public/:path*", destination: `${api}/api/public/:path*` }];
  },
  async headers() {
    return [
      {
        source: "/manage/:path*",
        headers: [
          ...securityHeaders,
          { key: "Cache-Control", value: "no-store" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex" },
        ],
      },
      { source: "/:path*", headers: securityHeaders },
    ];
  },
  webpack(config) {
    config.module.rules.push({
      test: /\.svg$/,
      use: ["@svgr/webpack"],
    });
    config.resolve.alias["@"] = path.resolve(dirname, "src");
    return config;
  },
};

export default nextConfig;
