/**
 * @openflare/errors - Standardized error handling for OpenFlare
 *
 * This package provides a unified error hierarchy for all OpenFlare packages,
 * ensuring consistent error handling, serialization, and type checking.
 *
 * @example Basic usage
 * ```typescript
 * import { OpenFlareError } from '@openflare/errors';
 *
 * throw new OpenFlareError('Something went wrong', 'MY_ERROR_CODE', {
 *   details: { field: 'value' },
 *   httpStatus: 400
 * });
 * ```
 *
 * @example Using type guard
 * ```typescript
 * import { isOpenFlareError } from '@openflare/errors';
 *
 * try {
 *   // some operation
 * } catch (error) {
 *   if (isOpenFlareError(error)) {
 *     console.log('Error code:', error.code);
 *     console.log('HTTP status:', error.httpStatus);
 *   }
 * }
 * ```
 *
 * @example Using factory functions
 * ```typescript
 * import { createNotFoundError, createValidationError } from '@openflare/errors';
 *
 * throw createNotFoundError('User', 'user-123');
 * throw createValidationError('Invalid email', { field: 'email' });
 * ```
 *
 * @example Error wrapping
 * ```typescript
 * import { wrapError } from '@openflare/errors';
 *
 * try {
 *   await someOperation();
 * } catch (error) {
 *   throw wrapError(error, 'OPERATION_FAILED', 'Failed to complete operation');
 * }
 * ```
 *
 * @packageDocumentation
 */

// Base error class and type guard
export {
  OpenFlareError,
  isOpenFlareError,
  type ApiErrorResponse,
  type OpenFlareErrorOptions,
} from './base.js';

// Error codes and registry
export {
  ErrorCodes,
  isValidErrorCode,
  getErrorCodeMetadata,
  type ErrorCodeMetadata,
} from './codes.js';

// Factory functions
export {
  createNotFoundError,
  createValidationError,
  createAuthenticationError,
  createInternalError,
  createNetworkError,
  createTimeoutError,
} from './factories.js';

// Utility functions
export {
  wrapError,
  formatError,
  logError,
  isSameErrorType,
  getErrorMessage,
  isErrorCausedBy,
  fromHttpResponse,
} from './utils.js';
