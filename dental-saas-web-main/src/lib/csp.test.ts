import { describe, expect, it } from "vitest";
import { buildCsp } from "./csp";

function directive(csp: string, name: string): string {
  return csp.split("; ").find((part) => part.startsWith(`${name} `)) ?? "";
}

describe("buildCsp", () => {
  it("only runs scripts with the nonce, from self or Turnstile", () => {
    const script = directive(buildCsp("abc123", false), "script-src");
    expect(script).toContain("'nonce-abc123'");
    expect(script).toContain("https://challenges.cloudflare.com");
    expect(script).not.toContain("'unsafe-inline'");
    expect(script).not.toContain("'unsafe-eval'");
  });

  it("allows eval and local websockets only in development", () => {
    const dev = buildCsp("n", true);
    expect(directive(dev, "script-src")).toContain("'unsafe-eval'");
    expect(directive(dev, "connect-src")).toContain("ws://localhost:*");
    expect(dev).not.toContain("upgrade-insecure-requests");

    const prod = buildCsp("n", false);
    expect(directive(prod, "connect-src")).not.toContain("ws://localhost");
    expect(prod).toContain("upgrade-insecure-requests");
  });

  it("blocks plugins, base tag hijack and foreign framing", () => {
    const csp = buildCsp("n", false);
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("frame-ancestors 'self'");
  });
});
