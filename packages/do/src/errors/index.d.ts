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
export { ErrorCode, ErrorCodeToHttpStatus } from './error-codes.js';
export { DomainError, type ApiError, type ApiErrorWithStatus, } from './base-error.js';
export { ValidationError, NotFoundError, UnauthorizedError, ForbiddenError, ConflictError, InternalError, TimeoutError, ServiceUnavailableError, } from './base-error.js';
//# sourceMappingURL=index.d.ts.map