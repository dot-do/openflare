/**
 * Standardized error handling for @openflare/do
 *
 * This module provides:
 * - ErrorCode enum with standard error codes
 * - DomainError base class with toApiError() serialization
 * - Concrete error classes for common error scenarios
 *
 * @module @openflare/do/errors
 */

// Error codes
export { ErrorCode, ErrorCodeToHttpStatus } from './error-codes.js';

// Base error class and types
export {
  DomainError,
  type ApiError,
  type ApiErrorWithStatus,
} from './base-error.js';

// Concrete error classes
export {
  ValidationError,
  NotFoundError,
  UnauthorizedError,
  ForbiddenError,
  ConflictError,
  InternalError,
  TimeoutError,
  ServiceUnavailableError,
} from './base-error.js';
