/**
 * Utility functions for error handling
 */

import { OpenFlareError, isOpenFlareError } from './base.js';

/**
 * Wrap an error with an OpenFlareError
 *
 * @param error - The error to wrap
 * @param code - Error code for the wrapper
 * @param message - Message for the wrapper error
 * @returns OpenFlareError wrapping the original error
 *
 * @example
 * ```typescript
 * try {
 *   await someOperation();
 * } catch (error) {
 *   throw wrapError(error, 'OPERATION_FAILED', 'Failed to complete operation');
 * }
 * ```
 */
export function wrapError(
  error: unknown,
  code: string,
  message: string
): OpenFlareError {
  const cause = error instanceof Error ? error : new Error(String(error));
  return new OpenFlareError(message, code, { cause });
}

/**
 * Format an error for display
 *
 * @param error - The error to format
 * @param includeStack - Whether to include stack trace (default: false)
 * @returns Formatted error string
 *
 * @example
 * ```typescript
 * const formatted = formatError(error);
 * console.log(formatted);
 * ```
 */
export function formatError(error: unknown, includeStack: boolean = false): string {
  if (isOpenFlareError(error)) {
    const lines: string[] = [
      `[${error.code}] ${error.message}`,
    ];

    if (error.details) {
      lines.push(`Details: ${JSON.stringify(error.details, null, 2)}`);
    }

    if (error.cause) {
      lines.push(`Caused by: ${error.cause.message}`);
    }

    if (includeStack && error.stack) {
      lines.push(`Stack trace:\n${error.stack}`);
    }

    return lines.join('\n');
  }

  if (error instanceof Error) {
    const lines: string[] = [`${error.name}: ${error.message}`];

    if (includeStack && error.stack) {
      lines.push(`Stack trace:\n${error.stack}`);
    }

    return lines.join('\n');
  }

  return String(error);
}

/**
 * Log an error with a custom logger function
 *
 * @param error - The error to log
 * @param logger - Logger function (defaults to console.error)
 *
 * @example
 * ```typescript
 * logError(error, (msg) => myLogger.error(msg));
 * ```
 */
export function logError(
  error: unknown,
  logger: (message: string) => void = console.error
): void {
  const formatted = formatError(error, true);
  logger(formatted);
}

/**
 * Compare two errors to check if they are the same type
 *
 * For OpenFlareErrors, compares error codes.
 * For standard errors, compares constructor names.
 *
 * @param error1 - First error
 * @param error2 - Second error
 * @returns true if errors are the same type
 *
 * @example
 * ```typescript
 * if (isSameErrorType(error1, error2)) {
 *   console.log('Both errors are the same type');
 * }
 * ```
 */
export function isSameErrorType(error1: unknown, error2: unknown): boolean {
  if (isOpenFlareError(error1) && isOpenFlareError(error2)) {
    return error1.code === error2.code;
  }

  if (error1 instanceof Error && error2 instanceof Error) {
    return error1.constructor.name === error2.constructor.name;
  }

  return false;
}

/**
 * Extract error message from unknown error
 *
 * @param error - The error to extract message from
 * @returns Error message string
 */
export function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

/**
 * Check if an error is caused by another error
 *
 * @param error - The error to check
 * @param targetCode - The target error code to look for
 * @returns true if the error or its cause chain contains the target code
 */
export function isErrorCausedBy(error: unknown, targetCode: string): boolean {
  if (!isOpenFlareError(error)) {
    return false;
  }

  // Check the error itself
  if (error.code === targetCode) {
    return true;
  }

  // Check the cause chain
  if (error.cause && isOpenFlareError(error.cause)) {
    return isErrorCausedBy(error.cause, targetCode);
  }

  return false;
}

/**
 * Create an error from an HTTP response
 *
 * @param status - HTTP status code
 * @param body - Response body
 * @returns OpenFlareError
 */
export function fromHttpResponse(
  status: number,
  body: unknown
): OpenFlareError {
  // Try to parse as API error response
  if (typeof body === 'object' && body !== null) {
    const obj = body as Record<string, unknown>;
    if (typeof obj.code === 'string' && typeof obj.message === 'string') {
      const httpStatus = typeof obj.httpStatus === 'number' ? obj.httpStatus : status;
      const details = typeof obj.details === 'object' && obj.details !== null
        ? (obj.details as Record<string, unknown>)
        : undefined;

      return new OpenFlareError(
        obj.message,
        obj.code,
        {
          httpStatus,
          ...(details !== undefined ? { details } : {}),
        }
      );
    }
  }

  // Fallback to generic error
  const message = typeof body === 'string' ? body : JSON.stringify(body);
  return new OpenFlareError(
    `HTTP ${status}: ${message}`,
    'HTTP_ERROR',
    { httpStatus: status }
  );
}
