/**
 * Factory functions for creating common error types
 */

import { OpenFlareError, type OpenFlareErrorOptions } from './base.js';
import { ErrorCodes } from './codes.js';

/**
 * Create a NOT_FOUND error
 *
 * @param resourceType - Type of resource that was not found
 * @param resourceId - ID of the resource that was not found
 * @param options - Additional error options
 * @returns OpenFlareError instance
 *
 * @example
 * ```typescript
 * throw createNotFoundError('User', 'user-123');
 * ```
 */
export function createNotFoundError(
  resourceType: string,
  resourceId: string,
  options?: OpenFlareErrorOptions
): OpenFlareError {
  return new OpenFlareError(
    `${resourceType} '${resourceId}' not found`,
    ErrorCodes.NOT_FOUND,
    {
      ...options,
      httpStatus: options?.httpStatus ?? 404,
      details: {
        resourceType,
        resourceId,
        ...options?.details,
      },
    }
  );
}

/**
 * Create a VALIDATION_ERROR
 *
 * @param message - Validation error message
 * @param details - Validation details (field, rule, etc.)
 * @param options - Additional error options
 * @returns OpenFlareError instance
 *
 * @example
 * ```typescript
 * throw createValidationError('Invalid email format', {
 *   field: 'email',
 *   value: 'invalid-email',
 *   rule: 'email_format'
 * });
 * ```
 */
export function createValidationError(
  message: string,
  details?: Record<string, unknown>,
  options?: OpenFlareErrorOptions
): OpenFlareError {
  return new OpenFlareError(
    message,
    ErrorCodes.VALIDATION_ERROR,
    {
      ...options,
      httpStatus: options?.httpStatus ?? 400,
      details: {
        ...details,
        ...options?.details,
      },
    }
  );
}

/**
 * Create an AUTHENTICATION_ERROR
 *
 * @param message - Authentication error message (defaults to generic message)
 * @param options - Additional error options
 * @returns OpenFlareError instance
 *
 * @example
 * ```typescript
 * throw createAuthenticationError('Invalid API key');
 * ```
 */
export function createAuthenticationError(
  message: string = 'Authentication required',
  options?: OpenFlareErrorOptions
): OpenFlareError {
  return new OpenFlareError(
    message,
    ErrorCodes.AUTHENTICATION_ERROR,
    {
      ...options,
      httpStatus: options?.httpStatus ?? 401,
    }
  );
}

/**
 * Create an INTERNAL_ERROR
 *
 * @param message - Internal error message
 * @param cause - Underlying cause error
 * @param options - Additional error options
 * @returns OpenFlareError instance
 *
 * @example
 * ```typescript
 * try {
 *   await database.query();
 * } catch (error) {
 *   throw createInternalError('Database query failed', error);
 * }
 * ```
 */
export function createInternalError(
  message: string,
  cause?: Error,
  options?: OpenFlareErrorOptions
): OpenFlareError {
  const finalCause = cause ?? options?.cause;
  const opts: OpenFlareErrorOptions = {
    ...options,
    httpStatus: options?.httpStatus ?? 500,
    ...(finalCause !== undefined ? { cause: finalCause } : {}),
  };
  return new OpenFlareError(message, ErrorCodes.INTERNAL_ERROR, opts);
}

/**
 * Create a NETWORK_ERROR
 *
 * @param message - Network error message
 * @param endpoint - Optional endpoint that failed
 * @param options - Additional error options
 * @returns OpenFlareError instance
 *
 * @example
 * ```typescript
 * throw createNetworkError('Connection refused', 'https://api.example.com');
 * ```
 */
export function createNetworkError(
  message: string,
  endpoint?: string,
  options?: OpenFlareErrorOptions
): OpenFlareError {
  return new OpenFlareError(
    message,
    ErrorCodes.NETWORK_ERROR,
    {
      ...options,
      httpStatus: options?.httpStatus ?? 503,
      details: {
        endpoint,
        ...options?.details,
      },
    }
  );
}

/**
 * Create a TIMEOUT_ERROR
 *
 * @param operation - Operation that timed out
 * @param timeoutMs - Timeout duration in milliseconds
 * @param options - Additional error options
 * @returns OpenFlareError instance
 *
 * @example
 * ```typescript
 * throw createTimeoutError('Database query', 5000);
 * ```
 */
export function createTimeoutError(
  operation: string,
  timeoutMs?: number,
  options?: OpenFlareErrorOptions
): OpenFlareError {
  const message = timeoutMs
    ? `${operation} timed out after ${timeoutMs}ms`
    : `${operation} timed out`;

  return new OpenFlareError(
    message,
    ErrorCodes.TIMEOUT_ERROR,
    {
      ...options,
      httpStatus: options?.httpStatus ?? 408,
      details: {
        operation,
        timeoutMs,
        ...options?.details,
      },
    }
  );
}
