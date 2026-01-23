/**
 * Base domain error class with API serialization support
 *
 * All domain-specific errors should extend this class to ensure
 * consistent error handling and API response formatting.
 *
 * @module @openflare/do/errors
 */

import { ErrorCode, ErrorCodeToHttpStatus } from './error-codes.js';

/**
 * Structured API error response
 */
export interface ApiError {
  /** Standardized error code for programmatic handling */
  code: ErrorCode;

  /** Human-readable error message */
  message: string;

  /** Additional error context and details */
  details?: Record<string, unknown>;
}

/**
 * Extended API error response with HTTP status
 */
export interface ApiErrorWithStatus extends ApiError {
  /** HTTP status code for the error */
  status: number;
}

/**
 * Base class for all domain errors in @openflare/do
 *
 * Provides standardized error codes and API serialization.
 *
 * @example
 * ```typescript
 * class ValidationError extends DomainError {
 *   constructor(message: string, field?: string) {
 *     super(message, ErrorCode.VALIDATION_ERROR, field ? { field } : undefined);
 *     this.name = 'ValidationError';
 *   }
 * }
 *
 * try {
 *   throw new ValidationError('Email is required', 'email');
 * } catch (error) {
 *   if (error instanceof DomainError) {
 *     const apiError = error.toApiError();
 *     // { code: 'VALIDATION_ERROR', message: 'Email is required', details: { field: 'email' } }
 *   }
 * }
 * ```
 */
export class DomainError extends Error {
  /** Standardized error code for programmatic handling */
  readonly code: ErrorCode;

  /** Additional error context and details */
  readonly details?: Record<string, unknown>;

  /**
   * Creates a new DomainError
   *
   * @param message - Human-readable error message
   * @param code - Standardized error code
   * @param details - Optional additional context
   */
  constructor(message: string, code: ErrorCode, details?: Record<string, unknown>) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.details = details;

    // Maintains proper stack trace in V8 environments
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }

  /**
   * Converts the error to an API-friendly format
   *
   * @returns Structured API error response
   *
   * @example
   * ```typescript
   * const error = new DomainError('Not found', ErrorCode.NOT_FOUND, { id: '123' });
   * const apiError = error.toApiError();
   * // { code: 'NOT_FOUND', message: 'Not found', details: { id: '123' } }
   * ```
   */
  toApiError(): ApiError {
    const result: ApiError = {
      code: this.code,
      message: this.message,
    };

    if (this.details !== undefined) {
      result.details = this.details;
    }

    return result;
  }

  /**
   * Converts the error to an API response with HTTP status
   *
   * @returns API error with corresponding HTTP status code
   *
   * @example
   * ```typescript
   * const error = new DomainError('Unauthorized', ErrorCode.UNAUTHORIZED);
   * const response = error.toApiErrorWithStatus();
   * // { code: 'UNAUTHORIZED', message: 'Unauthorized', status: 401 }
   * ```
   */
  toApiErrorWithStatus(): ApiErrorWithStatus {
    return {
      ...this.toApiError(),
      status: ErrorCodeToHttpStatus[this.code],
    };
  }

  /**
   * Gets the HTTP status code for this error
   *
   * @returns HTTP status code
   */
  get httpStatus(): number {
    return ErrorCodeToHttpStatus[this.code];
  }
}

// ============================================================================
// Concrete Error Classes
// ============================================================================

/**
 * Error thrown when input validation fails
 */
export class ValidationError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, ErrorCode.VALIDATION_ERROR, details);
    this.name = 'ValidationError';
  }
}

/**
 * Error thrown when a requested resource is not found
 */
export class NotFoundError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, ErrorCode.NOT_FOUND, details);
    this.name = 'NotFoundError';
  }
}

/**
 * Error thrown when authentication is required but not provided or invalid
 */
export class UnauthorizedError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, ErrorCode.UNAUTHORIZED, details);
    this.name = 'UnauthorizedError';
  }
}

/**
 * Error thrown when the user is authenticated but lacks permissions
 */
export class ForbiddenError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, ErrorCode.FORBIDDEN, details);
    this.name = 'ForbiddenError';
  }
}

/**
 * Error thrown when an operation conflicts with current state
 */
export class ConflictError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, ErrorCode.CONFLICT, details);
    this.name = 'ConflictError';
  }
}

/**
 * Error thrown for unexpected internal errors
 */
export class InternalError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, ErrorCode.INTERNAL_ERROR, details);
    this.name = 'InternalError';
  }
}

/**
 * Error thrown when an operation times out
 */
export class TimeoutError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, ErrorCode.TIMEOUT, details);
    this.name = 'TimeoutError';
  }
}

/**
 * Error thrown when a service is temporarily unavailable
 */
export class ServiceUnavailableError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, ErrorCode.SERVICE_UNAVAILABLE, details);
    this.name = 'ServiceUnavailableError';
  }
}
