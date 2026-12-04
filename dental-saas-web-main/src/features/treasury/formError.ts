import { ApiError } from "@/lib/api";

export function treasuryErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    return err.getFieldError("business_date") ?? err.message;
  }
  return err instanceof Error ? err.message : fallback;
}

export function treasuryFieldErrors(err: unknown): Record<string, string[]> {
  return err instanceof ApiError && err.errors ? err.errors : {};
}
