import { ValidationErrorMap } from "@/types";
import { getStaticMessage } from "@/lib/i18n/staticMessage";

export class ApiError extends Error {
  public readonly status: number;
  public readonly errors?: ValidationErrorMap;
  public readonly payload?: unknown;

  constructor(message: string, status: number, errors?: ValidationErrorMap, payload?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.errors = errors;
    this.payload = payload;

    // Maintain proper prototype chain for instanceof checks
    Object.setPrototypeOf(this, ApiError.prototype);
  }

  public isValidation(): boolean {
    return this.status === 422;
  }

  public isUnauthorized(): boolean {
    return this.status === 401;
  }

  public isForbidden(): boolean {
    return this.status === 403;
  }

  public isNotFound(): boolean {
    return this.status === 404;
  }

  /**
   * Get the first validation error message for a specific field, if any
   */
  public getFieldError(field: string): string | undefined {
    return this.errors?.[field]?.[0];
  }

  /**
   * Get the primary message to display: either the main error message or the first field validation error
   */
  public getDisplayMessage(fallback?: string): string {
    if (this.errors) {
      const firstField = Object.keys(this.errors)[0];
      if (firstField && this.errors[firstField]?.length) {
        return this.errors[firstField][0];
      }
    }
    if (this.message) {
      return this.message;
    }
    if (fallback) {
      return fallback;
    }
    return getStaticMessage("common.unexpectedError");
  }
}
