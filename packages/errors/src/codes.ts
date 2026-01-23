/**
 * Error code registry and validation
 *
 * All error codes follow the PACKAGE_ERROR_TYPE naming convention:
 * - All uppercase
 * - Underscore-separated
 * - Package prefix followed by error type
 *
 * Examples:
 * - DO_ICEBERG_NETWORK_ERROR
 * - RUNTIME_NOT_INITIALIZED
 * - TUNNEL_CONNECTION_FAILED
 */

/**
 * Metadata for an error code
 */
export interface ErrorCodeMetadata {
  /** The error code */
  code: string;
  /** Default HTTP status code */
  httpStatus: number;
  /** Package that owns this error code */
  package: string;
  /** Human-readable description */
  description: string;
}

/**
 * Registry of all error codes used across OpenFlare packages
 */
export const ErrorCodes = {
  // ============================================================================
  // Common error codes (used across multiple packages)
  // ============================================================================
  NOT_FOUND: 'NOT_FOUND',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  NETWORK_ERROR: 'NETWORK_ERROR',
  AUTHENTICATION_ERROR: 'AUTHENTICATION_ERROR',
  TIMEOUT_ERROR: 'TIMEOUT_ERROR',

  // ============================================================================
  // @openflare/do - Durable Objects package
  // ============================================================================

  // Iceberg errors
  ICEBERG_NETWORK_ERROR: 'ICEBERG_NETWORK_ERROR',
  ICEBERG_AUTH_ERROR: 'ICEBERG_AUTH_ERROR',
  ICEBERG_NOT_FOUND: 'ICEBERG_NOT_FOUND',
  ICEBERG_DATA_CORRUPTION: 'ICEBERG_DATA_CORRUPTION',
  ICEBERG_SCHEMA_VERSION: 'ICEBERG_SCHEMA_VERSION',
  ICEBERG_VALIDATION_ERROR: 'ICEBERG_VALIDATION_ERROR',

  // Fencing errors
  FENCING_LOCK_CONTENTION: 'FENCING_LOCK_CONTENTION',
  FENCING_TOKEN_ERROR: 'FENCING_TOKEN_ERROR',
  FENCING_NETWORK_ERROR: 'FENCING_NETWORK_ERROR',
  FENCING_AUTH_ERROR: 'FENCING_AUTH_ERROR',
  FENCING_STALE_LEADER: 'FENCING_STALE_LEADER',
  FENCING_QUORUM_ERROR: 'FENCING_QUORUM_ERROR',
  FENCING_VALIDATION_ERROR: 'FENCING_VALIDATION_ERROR',

  // WAL errors
  WAL_CORRUPTION: 'WAL_CORRUPTION',
  WAL_SEQUENCE_ERROR: 'WAL_SEQUENCE_ERROR',
  WAL_STORAGE_ERROR: 'WAL_STORAGE_ERROR',

  // Domain errors (DO package)
  DO_VALIDATION_ERROR: 'DO_VALIDATION_ERROR',
  DO_NOT_FOUND: 'DO_NOT_FOUND',
  DO_UNAUTHORIZED: 'DO_UNAUTHORIZED',
  DO_FORBIDDEN: 'DO_FORBIDDEN',
  DO_CONFLICT: 'DO_CONFLICT',
  DO_INTERNAL_ERROR: 'DO_INTERNAL_ERROR',
  DO_TIMEOUT: 'DO_TIMEOUT',
  DO_SERVICE_UNAVAILABLE: 'DO_SERVICE_UNAVAILABLE',

  // ============================================================================
  // @openflare/runtime - Runtime package
  // ============================================================================
  RUNTIME_ERROR: 'RUNTIME_ERROR',
  RUNTIME_NOT_INITIALIZED: 'RUNTIME_NOT_INITIALIZED',
  RUNTIME_DO_NOT_FOUND: 'RUNTIME_DO_NOT_FOUND',
  RUNTIME_PERSISTENCE_ERROR: 'RUNTIME_PERSISTENCE_ERROR',
  RUNTIME_INIT_FAILED: 'RUNTIME_INIT_FAILED',
  RUNTIME_WORKERD_NOT_CONFIGURED: 'RUNTIME_WORKERD_NOT_CONFIGURED',

  // ============================================================================
  // @openflare/tunnel - Tunnel package
  // ============================================================================
  TUNNEL_BINARY_NOT_FOUND: 'TUNNEL_BINARY_NOT_FOUND',
  TUNNEL_CONNECTION_TIMEOUT: 'TUNNEL_CONNECTION_TIMEOUT',
  TUNNEL_CONNECTION_FAILED: 'TUNNEL_CONNECTION_FAILED',
  TUNNEL_NOT_CONNECTED: 'TUNNEL_NOT_CONNECTED',
  TUNNEL_AUTH_FAILED: 'TUNNEL_AUTH_FAILED',
  TUNNEL_CONFIG_ERROR: 'TUNNEL_CONFIG_ERROR',
  TUNNEL_SHUTDOWN_FAILED: 'TUNNEL_SHUTDOWN_FAILED',
  TUNNEL_HEALTH_CHECK_FAILED: 'TUNNEL_HEALTH_CHECK_FAILED',
  TUNNEL_PROCESS_ERROR: 'TUNNEL_PROCESS_ERROR',

  // ============================================================================
  // @openflare/dev - Development/deployment package
  // ============================================================================
  DEV_AUTHENTICATION_ERROR: 'DEV_AUTHENTICATION_ERROR',
  DEV_CONFIGURATION_ERROR: 'DEV_CONFIGURATION_ERROR',
  DEV_DEPLOYMENT_ERROR: 'DEV_DEPLOYMENT_ERROR',
  DEV_NETWORK_ERROR: 'DEV_NETWORK_ERROR',
  DEV_VALIDATION_ERROR: 'DEV_VALIDATION_ERROR',
} as const;

/**
 * Error code metadata registry
 * @internal
 */
const ERROR_CODE_METADATA: Record<string, ErrorCodeMetadata> = {
  // Common codes
  NOT_FOUND: {
    code: 'NOT_FOUND',
    httpStatus: 404,
    package: '@openflare/errors',
    description: 'Resource not found',
  },
  VALIDATION_ERROR: {
    code: 'VALIDATION_ERROR',
    httpStatus: 400,
    package: '@openflare/errors',
    description: 'Validation failed',
  },
  INTERNAL_ERROR: {
    code: 'INTERNAL_ERROR',
    httpStatus: 500,
    package: '@openflare/errors',
    description: 'Internal server error',
  },
  NETWORK_ERROR: {
    code: 'NETWORK_ERROR',
    httpStatus: 503,
    package: '@openflare/errors',
    description: 'Network operation failed',
  },
  AUTHENTICATION_ERROR: {
    code: 'AUTHENTICATION_ERROR',
    httpStatus: 401,
    package: '@openflare/errors',
    description: 'Authentication failed',
  },
  TIMEOUT_ERROR: {
    code: 'TIMEOUT_ERROR',
    httpStatus: 408,
    package: '@openflare/errors',
    description: 'Operation timed out',
  },

  // Iceberg errors
  ICEBERG_NETWORK_ERROR: {
    code: 'ICEBERG_NETWORK_ERROR',
    httpStatus: 503,
    package: '@openflare/do',
    description: 'Iceberg network operation failed',
  },
  ICEBERG_AUTH_ERROR: {
    code: 'ICEBERG_AUTH_ERROR',
    httpStatus: 401,
    package: '@openflare/do',
    description: 'Iceberg authentication failed',
  },
  ICEBERG_NOT_FOUND: {
    code: 'ICEBERG_NOT_FOUND',
    httpStatus: 404,
    package: '@openflare/do',
    description: 'Iceberg resource not found',
  },
  ICEBERG_DATA_CORRUPTION: {
    code: 'ICEBERG_DATA_CORRUPTION',
    httpStatus: 500,
    package: '@openflare/do',
    description: 'Iceberg data corruption detected',
  },
  ICEBERG_SCHEMA_VERSION: {
    code: 'ICEBERG_SCHEMA_VERSION',
    httpStatus: 500,
    package: '@openflare/do',
    description: 'Iceberg schema version mismatch',
  },
  ICEBERG_VALIDATION_ERROR: {
    code: 'ICEBERG_VALIDATION_ERROR',
    httpStatus: 400,
    package: '@openflare/do',
    description: 'Iceberg validation failed',
  },

  // Fencing errors
  FENCING_LOCK_CONTENTION: {
    code: 'FENCING_LOCK_CONTENTION',
    httpStatus: 409,
    package: '@openflare/do',
    description: 'Lock contention detected',
  },
  FENCING_TOKEN_ERROR: {
    code: 'FENCING_TOKEN_ERROR',
    httpStatus: 401,
    package: '@openflare/do',
    description: 'Invalid fencing token',
  },
  FENCING_NETWORK_ERROR: {
    code: 'FENCING_NETWORK_ERROR',
    httpStatus: 503,
    package: '@openflare/do',
    description: 'Fencing network operation failed',
  },
  FENCING_AUTH_ERROR: {
    code: 'FENCING_AUTH_ERROR',
    httpStatus: 401,
    package: '@openflare/do',
    description: 'Fencing authentication failed',
  },
  FENCING_STALE_LEADER: {
    code: 'FENCING_STALE_LEADER',
    httpStatus: 409,
    package: '@openflare/do',
    description: 'Stale leader detected',
  },
  FENCING_QUORUM_ERROR: {
    code: 'FENCING_QUORUM_ERROR',
    httpStatus: 503,
    package: '@openflare/do',
    description: 'Quorum not reached',
  },
  FENCING_VALIDATION_ERROR: {
    code: 'FENCING_VALIDATION_ERROR',
    httpStatus: 400,
    package: '@openflare/do',
    description: 'Fencing validation failed',
  },

  // WAL errors
  WAL_CORRUPTION: {
    code: 'WAL_CORRUPTION',
    httpStatus: 500,
    package: '@openflare/do',
    description: 'WAL corruption detected',
  },
  WAL_SEQUENCE_ERROR: {
    code: 'WAL_SEQUENCE_ERROR',
    httpStatus: 500,
    package: '@openflare/do',
    description: 'WAL sequence error',
  },
  WAL_STORAGE_ERROR: {
    code: 'WAL_STORAGE_ERROR',
    httpStatus: 500,
    package: '@openflare/do',
    description: 'WAL storage operation failed',
  },

  // Domain errors
  DO_VALIDATION_ERROR: {
    code: 'DO_VALIDATION_ERROR',
    httpStatus: 400,
    package: '@openflare/do',
    description: 'DO validation failed',
  },
  DO_NOT_FOUND: {
    code: 'DO_NOT_FOUND',
    httpStatus: 404,
    package: '@openflare/do',
    description: 'DO resource not found',
  },
  DO_UNAUTHORIZED: {
    code: 'DO_UNAUTHORIZED',
    httpStatus: 401,
    package: '@openflare/do',
    description: 'DO unauthorized access',
  },
  DO_FORBIDDEN: {
    code: 'DO_FORBIDDEN',
    httpStatus: 403,
    package: '@openflare/do',
    description: 'DO forbidden access',
  },
  DO_CONFLICT: {
    code: 'DO_CONFLICT',
    httpStatus: 409,
    package: '@openflare/do',
    description: 'DO resource conflict',
  },
  DO_INTERNAL_ERROR: {
    code: 'DO_INTERNAL_ERROR',
    httpStatus: 500,
    package: '@openflare/do',
    description: 'DO internal error',
  },
  DO_TIMEOUT: {
    code: 'DO_TIMEOUT',
    httpStatus: 408,
    package: '@openflare/do',
    description: 'DO operation timed out',
  },
  DO_SERVICE_UNAVAILABLE: {
    code: 'DO_SERVICE_UNAVAILABLE',
    httpStatus: 503,
    package: '@openflare/do',
    description: 'DO service unavailable',
  },

  // Runtime errors
  RUNTIME_ERROR: {
    code: 'RUNTIME_ERROR',
    httpStatus: 500,
    package: '@openflare/runtime',
    description: 'Runtime error',
  },
  RUNTIME_NOT_INITIALIZED: {
    code: 'RUNTIME_NOT_INITIALIZED',
    httpStatus: 500,
    package: '@openflare/runtime',
    description: 'Runtime not initialized',
  },
  RUNTIME_DO_NOT_FOUND: {
    code: 'RUNTIME_DO_NOT_FOUND',
    httpStatus: 404,
    package: '@openflare/runtime',
    description: 'Runtime DO not found',
  },
  RUNTIME_PERSISTENCE_ERROR: {
    code: 'RUNTIME_PERSISTENCE_ERROR',
    httpStatus: 500,
    package: '@openflare/runtime',
    description: 'Runtime persistence failed',
  },
  RUNTIME_INIT_FAILED: {
    code: 'RUNTIME_INIT_FAILED',
    httpStatus: 500,
    package: '@openflare/runtime',
    description: 'Runtime initialization failed',
  },
  RUNTIME_WORKERD_NOT_CONFIGURED: {
    code: 'RUNTIME_WORKERD_NOT_CONFIGURED',
    httpStatus: 500,
    package: '@openflare/runtime',
    description: 'Workerd not configured',
  },

  // Tunnel errors
  TUNNEL_BINARY_NOT_FOUND: {
    code: 'TUNNEL_BINARY_NOT_FOUND',
    httpStatus: 500,
    package: '@openflare/tunnel',
    description: 'Tunnel binary not found',
  },
  TUNNEL_CONNECTION_TIMEOUT: {
    code: 'TUNNEL_CONNECTION_TIMEOUT',
    httpStatus: 408,
    package: '@openflare/tunnel',
    description: 'Tunnel connection timeout',
  },
  TUNNEL_CONNECTION_FAILED: {
    code: 'TUNNEL_CONNECTION_FAILED',
    httpStatus: 503,
    package: '@openflare/tunnel',
    description: 'Tunnel connection failed',
  },
  TUNNEL_NOT_CONNECTED: {
    code: 'TUNNEL_NOT_CONNECTED',
    httpStatus: 503,
    package: '@openflare/tunnel',
    description: 'Tunnel not connected',
  },
  TUNNEL_AUTH_FAILED: {
    code: 'TUNNEL_AUTH_FAILED',
    httpStatus: 401,
    package: '@openflare/tunnel',
    description: 'Tunnel authentication failed',
  },
  TUNNEL_CONFIG_ERROR: {
    code: 'TUNNEL_CONFIG_ERROR',
    httpStatus: 500,
    package: '@openflare/tunnel',
    description: 'Tunnel configuration error',
  },
  TUNNEL_SHUTDOWN_FAILED: {
    code: 'TUNNEL_SHUTDOWN_FAILED',
    httpStatus: 500,
    package: '@openflare/tunnel',
    description: 'Tunnel shutdown failed',
  },
  TUNNEL_HEALTH_CHECK_FAILED: {
    code: 'TUNNEL_HEALTH_CHECK_FAILED',
    httpStatus: 503,
    package: '@openflare/tunnel',
    description: 'Tunnel health check failed',
  },
  TUNNEL_PROCESS_ERROR: {
    code: 'TUNNEL_PROCESS_ERROR',
    httpStatus: 500,
    package: '@openflare/tunnel',
    description: 'Tunnel process error',
  },

  // Dev errors
  DEV_AUTHENTICATION_ERROR: {
    code: 'DEV_AUTHENTICATION_ERROR',
    httpStatus: 401,
    package: '@openflare/dev',
    description: 'Development authentication failed',
  },
  DEV_CONFIGURATION_ERROR: {
    code: 'DEV_CONFIGURATION_ERROR',
    httpStatus: 500,
    package: '@openflare/dev',
    description: 'Development configuration error',
  },
  DEV_DEPLOYMENT_ERROR: {
    code: 'DEV_DEPLOYMENT_ERROR',
    httpStatus: 500,
    package: '@openflare/dev',
    description: 'Deployment failed',
  },
  DEV_NETWORK_ERROR: {
    code: 'DEV_NETWORK_ERROR',
    httpStatus: 503,
    package: '@openflare/dev',
    description: 'Development network error',
  },
  DEV_VALIDATION_ERROR: {
    code: 'DEV_VALIDATION_ERROR',
    httpStatus: 400,
    package: '@openflare/dev',
    description: 'Development validation failed',
  },
};

/**
 * Check if an error code is valid and registered
 *
 * @param code - The error code to validate
 * @returns true if the code is registered
 */
export function isValidErrorCode(code: string): boolean {
  return code in ERROR_CODE_METADATA;
}

/**
 * Get metadata for an error code
 *
 * @param code - The error code
 * @returns Metadata for the error code, or undefined if not found
 */
export function getErrorCodeMetadata(code: string): ErrorCodeMetadata | undefined {
  return ERROR_CODE_METADATA[code];
}
