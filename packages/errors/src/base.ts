/**
 * Base OpenFlareError class with standardized properties
 */

/**
 * API error response format for serialization
 */
export interface ApiErrorResponse {
  code: string;
  message: string;
  httpStatus: number;
  details?: Record<string, unknown>;
}

/**
 * Options for creating an OpenFlareError
 */
export interface OpenFlareErrorOptions {
  /** Optional underlying cause error */
  cause?: Error;
  /** Optional details object for additional context */
  details?: Record<string, unknown>;
  /** Optional HTTP status code (defaults based on error code) */
  httpStatus?: number;
}

/**
 * Base error class for all OpenFlare errors.
 *
 * All errors in OpenFlare packages should extend this class to ensure
 * consistent error handling, serialization, and type checking.
 *
 * @example
 * ```typescript
 * class MyCustomError extends OpenFlareError {
 *   constructor(message: string, options?: OpenFlareErrorOptions) {
 *     super(message, 'MY_CUSTOM_ERROR', options);
 *     this.name = 'MyCustomError';
 *   }
 * }
 * ```
 */
export class OpenFlareError extends Error {
  /** Error code following PACKAGE_ERROR_TYPE naming convention */
  readonly code: string;

  /** Optional underlying cause error */
  declare readonly cause?: Error;

  /** Optional details for additional context */
  readonly details?: Record<string, unknown>;

  /** HTTP status code for API responses */
  readonly httpStatus: number;

  /**
   * Create a new OpenFlareError
   *
   * @param message - Human-readable error message
   * @param code - Error code (should follow PACKAGE_ERROR_TYPE convention)
   * @param options - Optional error options
   */
  constructor(
    message: string,
    code: string,
    options?: OpenFlareErrorOptions
  ) {
    super(message);
    this.name = 'OpenFlareError';
    this.code = code;
    if (options?.cause !== undefined) {
      this.cause = options.cause;
    }
    if (options?.details !== undefined) {
      this.details = options.details;
    }
    this.httpStatus = options?.httpStatus ?? this.getDefaultHttpStatus(code);

    // Maintain proper stack trace (V8 only)
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }

  /**
   * Get default HTTP status code based on error code
   * @internal
   */
  private getDefaultHttpStatus(code: string): number {
    // Map common error codes to HTTP status codes
    if (code.includes('NOT_FOUND')) return 404;
    if (code.includes('VALIDATION')) return 400;
    if (code.includes('AUTHENTICATION') || code.includes('AUTH')) return 401;
    if (code.includes('FORBIDDEN')) return 403;
    if (code.includes('CONFLICT')) return 409;
    if (code.includes('TIMEOUT')) return 408;
    if (code.includes('SERVICE_UNAVAILABLE') || code.includes('UNAVAILABLE')) return 503;
    if (code.includes('NETWORK')) return 503;

    // Default to 500 for internal/unknown errors
    return 500;
  }

  /**
   * Serialize error to API error response format
   *
   * This method excludes sensitive information like stack traces
   * and internal cause details by default.
   *
   * @returns API-safe error response object
   */
  toApiError(): ApiErrorResponse {
    const response: ApiErrorResponse = {
      code: this.code,
      message: this.message,
      httpStatus: this.httpStatus,
    };

    // Include details if present
    if (this.details) {
      response.details = this.details;
    }

    return response;
  }

  /**
   * Convert error to JSON (for logging/debugging)
   * @internal
   */
  toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      code: this.code,
      message: this.message,
      httpStatus: this.httpStatus,
      details: this.details,
      cause: this.cause ? {
        name: this.cause.name,
        message: this.cause.message,
      } : undefined,
      stack: this.stack,
    };
  }
}

/**
 * Type guard to check if an error is an OpenFlareError
 *
 * @param error - The value to check
 * @returns true if error is an OpenFlareError instance
 *
 * @example
 * ```typescript
 * try {
 *   // some operation
 * } catch (error) {
 *   if (isOpenFlareError(error)) {
 *     console.log('Error code:', error.code);
 *     console.log('HTTP status:', error.httpStatus);
 *   }
 * }
 * ```
 */
export function isOpenFlareError(error: unknown): error is OpenFlareError {
  return error instanceof OpenFlareError;
}
