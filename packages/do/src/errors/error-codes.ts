/**
 * Standardized error codes for the @openflare/do package
 *
 * These codes provide consistent API error responses across all modules.
 *
 * @module @openflare/do/errors
 */

/**
 * Standard error codes for API responses
 *
 * Use these codes to categorize errors for programmatic handling
 * by API consumers.
 */
export enum ErrorCode {
  /** Input validation failed (e.g., invalid parameters, malformed data) */
  VALIDATION_ERROR = 'VALIDATION_ERROR',

  /** Requested resource was not found */
  NOT_FOUND = 'NOT_FOUND',

  /** Authentication required but not provided or invalid */
  UNAUTHORIZED = 'UNAUTHORIZED',

  /** Authenticated but lacking required permissions */
  FORBIDDEN = 'FORBIDDEN',

  /** Operation conflicts with current state (e.g., duplicate, version mismatch) */
  CONFLICT = 'CONFLICT',

  /** Unexpected server-side error */
  INTERNAL_ERROR = 'INTERNAL_ERROR',

  /** Operation exceeded time limit */
  TIMEOUT = 'TIMEOUT',

  /** Service temporarily unavailable (e.g., overloaded, maintenance) */
  SERVICE_UNAVAILABLE = 'SERVICE_UNAVAILABLE',
}

/**
 * HTTP status codes corresponding to each error code
 */
export const ErrorCodeToHttpStatus: Record<ErrorCode, number> = {
  [ErrorCode.VALIDATION_ERROR]: 400,
  [ErrorCode.NOT_FOUND]: 404,
  [ErrorCode.UNAUTHORIZED]: 401,
  [ErrorCode.FORBIDDEN]: 403,
  [ErrorCode.CONFLICT]: 409,
  [ErrorCode.INTERNAL_ERROR]: 500,
  [ErrorCode.TIMEOUT]: 408,
  [ErrorCode.SERVICE_UNAVAILABLE]: 503,
};
