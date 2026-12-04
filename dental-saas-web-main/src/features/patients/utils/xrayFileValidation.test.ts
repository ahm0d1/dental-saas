import { describe, expect, it } from "vitest";
import { validateXrayFile } from "./xrayFileValidation";

describe("validateXrayFile", () => {
  it("accepts allowed mime types under size limit", () => {
    const file = new File(["x"], "scan.pdf", { type: "application/pdf" });
    expect(validateXrayFile(file)).toBeNull();
  });

  it("rejects disallowed types", () => {
    const file = new File(["x"], "scan.exe", { type: "application/octet-stream" });
    expect(validateXrayFile(file)).toBe("invalidType");
  });

  it("rejects files over 10 MB", () => {
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "big.png", { type: "image/png" });
    expect(validateXrayFile(big)).toBe("tooLarge");
  });
});
