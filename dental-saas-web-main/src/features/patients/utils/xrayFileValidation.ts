export const XRAY_MAX_FILE_BYTES = 10 * 1024 * 1024;

export const XRAY_ACCEPTED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "application/pdf",
] as const;

export const XRAY_FILE_INPUT_ACCEPT = XRAY_ACCEPTED_MIME_TYPES.join(",");

export type XrayFileValidationKey = "invalidType" | "tooLarge";

export function validateXrayFile(file: File): XrayFileValidationKey | null {
  if (!XRAY_ACCEPTED_MIME_TYPES.includes(file.type as (typeof XRAY_ACCEPTED_MIME_TYPES)[number])) {
    return "invalidType";
  }
  if (file.size > XRAY_MAX_FILE_BYTES) {
    return "tooLarge";
  }
  return null;
}

export function isXrayImageMime(mime: string): boolean {
  return mime === "image/jpeg" || mime === "image/png";
}
