/**
 * Test suite for unified error code standardization
 *
 * These tests verify that domain errors across the OpenFlare project
 * can be converted to a standardized API format for consistent error
 * responses to clients.
 *
 * Issue: openflare-6ey - [RED] Test error code standardization
 */

import { describe, it, expect } from 'vitest';

// Import domain error classes
import {
  IcebergError,
  NetworkError as IcebergNetworkError,
  AuthenticationError as IcebergAuthError,
  NotFoundError,
  DataCorruptionError,
  SchemaVersionError,
  FencingError,
  LockContentionError,
  TokenError,
  FencingNetworkError,
  FencingAuthenticationError as FencingAuthError,
  StaleLeaderError,
  QuorumError,
} from '@openflare/do';

import {
  RuntimeError,
  DONotFoundError,
  NotInitializedError,
  PersistenceError,
} from '@openflare/runtime';

// ============================================================================
// Expected Types (these should exist in a shared location)
// ============================================================================

/**
 * Expected API error format for HTTP responses
 */
interface ApiError {
  /** Machine-readable error code */
  code: string;
  /** Human-readable error message */
  message: string;
  /** HTTP status code to use */
  statusCode: number;
  /** Additional error details (optional) */
  details?: Record<string, unknown>;
}

/**
 * Expected interface for domain errors that can convert to API format
 */
interface ToApiError {
  toApiError(): ApiError;
}

/**
 * Expected ErrorCode enum values
 * These should be defined in a shared package like @openflare/errors
 */
const ExpectedErrorCodes = {
  // Iceberg error codes
  ICEBERG_ERROR: 'ICEBERG_ERROR',
  ICEBERG_NETWORK_ERROR: 'ICEBERG_NETWORK_ERROR',
  ICEBERG_AUTH_ERROR: 'ICEBERG_AUTH_ERROR',
  ICEBERG_NOT_FOUND: 'ICEBERG_NOT_FOUND',
  ICEBERG_DATA_CORRUPTION: 'ICEBERG_DATA_CORRUPTION',
  ICEBERG_SCHEMA_VERSION_MISMATCH: 'ICEBERG_SCHEMA_VERSION_MISMATCH',

  // Fencing error codes
  FENCING_ERROR: 'FENCING_ERROR',
  FENCING_LOCK_CONTENTION: 'FENCING_LOCK_CONTENTION',
  FENCING_TOKEN_ERROR: 'FENCING_TOKEN_ERROR',
  FENCING_NETWORK_ERROR: 'FENCING_NETWORK_ERROR',
  FENCING_AUTH_ERROR: 'FENCING_AUTH_ERROR',
  FENCING_STALE_LEADER: 'FENCING_STALE_LEADER',
  FENCING_QUORUM_ERROR: 'FENCING_QUORUM_ERROR',

  // Runtime error codes
  RUNTIME_ERROR: 'RUNTIME_ERROR',
  RUNTIME_DO_NOT_FOUND: 'RUNTIME_DO_NOT_FOUND',
  RUNTIME_NOT_INITIALIZED: 'RUNTIME_NOT_INITIALIZED',
  RUNTIME_PERSISTENCE_ERROR: 'RUNTIME_PERSISTENCE_ERROR',
} as const;

// ============================================================================
// Test 1: Shared ErrorCode enum exists
// ============================================================================

describe('Shared ErrorCode enum', () => {
  it('should export ErrorCode enum from a common location', async () => {
    // This test expects a shared error codes module to exist
    // Currently, error codes are scattered across different packages
    const errorsModule = await import('@openflare/errors').catch(() => null);

    expect(errorsModule).not.toBeNull();
    expect(errorsModule).toHaveProperty('ErrorCode');
  });

  it('should define all expected error codes', async () => {
    const errorsModule = await import('@openflare/errors').catch(() => null);

    expect(errorsModule).not.toBeNull();

    const { ErrorCode } = errorsModule as { ErrorCode: Record<string, string> };

    // Verify all expected codes exist
    for (const [key, value] of Object.entries(ExpectedErrorCodes)) {
      expect(ErrorCode).toHaveProperty(key);
      expect(ErrorCode[key]).toBe(value);
    }
  });

  it('should export ApiError type from shared location', async () => {
    const errorsModule = await import('@openflare/errors').catch(() => null);

    expect(errorsModule).not.toBeNull();
    // The module should export the ApiError type
    // This is a type-level check, so we verify it exports something
    expect(errorsModule).toHaveProperty('isApiError');
  });
});

// ============================================================================
// Test 2: Iceberg errors have toApiError() method
// ============================================================================

describe('Iceberg errors toApiError()', () => {
  it('IcebergError should have toApiError method', () => {
    const error = new IcebergError('Test error', 'TEST_CODE');

    expect(error).toHaveProperty('toApiError');
    expect(typeof (error as unknown as ToApiError).toApiError).toBe('function');
  });

  it('IcebergError.toApiError() should return valid ApiError', () => {
    const error = new IcebergError('Test error', 'ICEBERG_ERROR');
    const apiError = (error as unknown as ToApiError).toApiError();

    expect(apiError).toHaveProperty('code');
    expect(apiError).toHaveProperty('message');
    expect(apiError).toHaveProperty('statusCode');
    expect(apiError.code).toBe('ICEBERG_ERROR');
    expect(apiError.message).toBe('Test error');
    expect(typeof apiError.statusCode).toBe('number');
  });

  it('IcebergNetworkError should map to 503 status', () => {
    const error = new IcebergNetworkError('Network failed');
    const apiError = (error as unknown as ToApiError).toApiError();

    expect(apiError.code).toBe('ICEBERG_NETWORK_ERROR');
    expect(apiError.statusCode).toBe(503); // Service Unavailable
  });

  it('IcebergAuthError should map to 401 status', () => {
    const error = new IcebergAuthError('Invalid credentials');
    const apiError = (error as unknown as ToApiError).toApiError();

    expect(apiError.code).toBe('ICEBERG_AUTH_ERROR');
    expect(apiError.statusCode).toBe(401); // Unauthorized
  });

  it('NotFoundError should map to 404 status', () => {
    const error = new NotFoundError('Resource not found');
    const apiError = (error as unknown as ToApiError).toApiError();

    expect(apiError.code).toBe('ICEBERG_NOT_FOUND');
    expect(apiError.statusCode).toBe(404); // Not Found
  });

  it('DataCorruptionError should map to 500 status', () => {
    const error = new DataCorruptionError('Data corrupted');
    const apiError = (error as unknown as ToApiError).toApiError();

    expect(apiError.code).toBe('ICEBERG_DATA_CORRUPTION');
    expect(apiError.statusCode).toBe(500); // Internal Server Error
  });

  it('SchemaVersionError should map to 409 status', () => {
    const error = new SchemaVersionError('Schema mismatch');
    const apiError = (error as unknown as ToApiError).toApiError();

    expect(apiError.code).toBe('ICEBERG_SCHEMA_VERSION_MISMATCH');
    expect(apiError.statusCode).toBe(409); // Conflict
  });
});

// ============================================================================
// Test 3: Fencing errors have toApiError() method
// ============================================================================

describe('Fencing errors toApiError()', () => {
  it('FencingError should have toApiError method', () => {
    const error = new FencingError('Test error', 'TEST_CODE');

    expect(error).toHaveProperty('toApiError');
    expect(typeof (error as unknown as ToApiError).toApiError).toBe('function');
  });

  it('FencingError.toApiError() should return valid ApiError', () => {
    const error = new FencingError('Test error', 'FENCING_ERROR');
    const apiError = (error as unknown as ToApiError).toApiError();

    expect(apiError).toHaveProperty('code');
    expect(apiError).toHaveProperty('message');
    expect(apiError).toHaveProperty('statusCode');
    expect(apiError.code).toBe('FENCING_ERROR');
    expect(apiError.message).toBe('Test error');
    expect(typeof apiError.statusCode).toBe('number');
  });

  it('LockContentionError should map to 409 status with holderId', () => {
    const error = new LockContentionError('other-instance-123');
    const apiError = (error as unknown as ToApiError).toApiError();

    expect(apiError.code).toBe('FENCING_LOCK_CONTENTION');
    expect(apiError.statusCode).toBe(409); // Conflict
    expect(apiError.details).toHaveProperty('holderId', 'other-instance-123');
  });

  it('TokenError should map to 400 status', () => {
    const error = new TokenError('Invalid token');
    const apiError = (error as unknown as ToApiError).toApiError();

    expect(apiError.code).toBe('FENCING_TOKEN_ERROR');
    expect(apiError.statusCode).toBe(400); // Bad Request
  });

  it('FencingNetworkError should map to 503 status', () => {
    const error = new FencingNetworkError('Network failed');
    const apiError = (error as unknown as ToApiError).toApiError();

    expect(apiError.code).toBe('FENCING_NETWORK_ERROR');
    expect(apiError.statusCode).toBe(503); // Service Unavailable
  });

  it('FencingAuthError should map to 401 status', () => {
    const error = new FencingAuthError('Auth failed');
    const apiError = (error as unknown as ToApiError).toApiError();

    expect(apiError.code).toBe('FENCING_AUTH_ERROR');
    expect(apiError.statusCode).toBe(401); // Unauthorized
  });

  it('StaleLeaderError should map to 409 status with leader info', () => {
    const error = new StaleLeaderError('new-leader-456', 5);
    const apiError = (error as unknown as ToApiError).toApiError();

    expect(apiError.code).toBe('FENCING_STALE_LEADER');
    expect(apiError.statusCode).toBe(409); // Conflict
    expect(apiError.details).toHaveProperty('currentLeaderId', 'new-leader-456');
    expect(apiError.details).toHaveProperty('currentEpoch', 5);
  });

  it('QuorumError should map to 503 status', () => {
    const error = new QuorumError('Quorum not reached');
    const apiError = (error as unknown as ToApiError).toApiError();

    expect(apiError.code).toBe('FENCING_QUORUM_ERROR');
    expect(apiError.statusCode).toBe(503); // Service Unavailable
  });
});

// ============================================================================
// Test 4: Runtime errors have toApiError() method
// ============================================================================

describe('Runtime errors toApiError()', () => {
  it('RuntimeError should have toApiError method', () => {
    const error = new RuntimeError('Test error', 'TEST_CODE');

    expect(error).toHaveProperty('toApiError');
    expect(typeof (error as unknown as ToApiError).toApiError).toBe('function');
  });

  it('RuntimeError.toApiError() should return valid ApiError', () => {
    const error = new RuntimeError('Test error', 'RUNTIME_ERROR');
    const apiError = (error as unknown as ToApiError).toApiError();

    expect(apiError).toHaveProperty('code');
    expect(apiError).toHaveProperty('message');
    expect(apiError).toHaveProperty('statusCode');
    expect(apiError.code).toBe('RUNTIME_ERROR');
    expect(apiError.message).toBe('Test error');
    expect(typeof apiError.statusCode).toBe('number');
  });

  it('DONotFoundError should map to 404 status with doId', () => {
    const error = new DONotFoundError('my-durable-object-123');
    const apiError = (error as unknown as ToApiError).toApiError();

    expect(apiError.code).toBe('RUNTIME_DO_NOT_FOUND');
    expect(apiError.statusCode).toBe(404); // Not Found
    expect(apiError.details).toHaveProperty('doId', 'my-durable-object-123');
  });

  it('NotInitializedError should map to 500 status', () => {
    const error = new NotInitializedError();
    const apiError = (error as unknown as ToApiError).toApiError();

    expect(apiError.code).toBe('RUNTIME_NOT_INITIALIZED');
    expect(apiError.statusCode).toBe(500); // Internal Server Error
  });

  it('PersistenceError should map to 500 status with cause', () => {
    const cause = new Error('Underlying storage error');
    const error = new PersistenceError('Failed to persist state', cause);
    const apiError = (error as unknown as ToApiError).toApiError();

    expect(apiError.code).toBe('RUNTIME_PERSISTENCE_ERROR');
    expect(apiError.statusCode).toBe(500); // Internal Server Error
    expect(apiError.details).toHaveProperty('cause', 'Underlying storage error');
  });
});

// ============================================================================
// Test 5: All error codes are documented
// ============================================================================

describe('Error code documentation', () => {
  it('should export error code documentation', async () => {
    const errorsModule = await import('@openflare/errors').catch(() => null);

    expect(errorsModule).not.toBeNull();
    expect(errorsModule).toHaveProperty('ERROR_CODE_DOCS');
  });

  it('should have documentation for each error code', async () => {
    const errorsModule = await import('@openflare/errors').catch(() => null);

    expect(errorsModule).not.toBeNull();

    const { ERROR_CODE_DOCS, ErrorCode } = errorsModule as {
      ERROR_CODE_DOCS: Record<string, { description: string; httpStatus: number }>;
      ErrorCode: Record<string, string>;
    };

    // Every error code should have documentation
    for (const code of Object.values(ErrorCode)) {
      expect(ERROR_CODE_DOCS).toHaveProperty(code);
      expect(ERROR_CODE_DOCS[code]).toHaveProperty('description');
      expect(ERROR_CODE_DOCS[code]).toHaveProperty('httpStatus');
      expect(typeof ERROR_CODE_DOCS[code].description).toBe('string');
      expect(ERROR_CODE_DOCS[code].description.length).toBeGreaterThan(0);
      expect(typeof ERROR_CODE_DOCS[code].httpStatus).toBe('number');
    }
  });

  it('should have valid HTTP status codes in documentation', async () => {
    const errorsModule = await import('@openflare/errors').catch(() => null);

    expect(errorsModule).not.toBeNull();

    const { ERROR_CODE_DOCS } = errorsModule as {
      ERROR_CODE_DOCS: Record<string, { description: string; httpStatus: number }>;
    };

    // All HTTP status codes should be valid (100-599)
    for (const [code, doc] of Object.entries(ERROR_CODE_DOCS)) {
      expect(doc.httpStatus).toBeGreaterThanOrEqual(100);
      expect(doc.httpStatus).toBeLessThan(600);
    }
  });
});

// ============================================================================
// Test 6: Domain errors can be converted to API format
// ============================================================================

describe('Domain error to API conversion', () => {
  it('should export a utility function to convert any domain error to ApiError', async () => {
    const errorsModule = await import('@openflare/errors').catch(() => null);

    expect(errorsModule).not.toBeNull();
    expect(errorsModule).toHaveProperty('toApiError');
    expect(typeof (errorsModule as { toApiError: unknown }).toApiError).toBe('function');
  });

  it('toApiError should handle IcebergError', async () => {
    const errorsModule = await import('@openflare/errors').catch(() => null);

    expect(errorsModule).not.toBeNull();

    const { toApiError } = errorsModule as { toApiError: (error: Error) => ApiError };
    const error = new IcebergError('Test error', 'TEST');
    const apiError = toApiError(error);

    expect(apiError).toHaveProperty('code');
    expect(apiError).toHaveProperty('message');
    expect(apiError).toHaveProperty('statusCode');
  });

  it('toApiError should handle FencingError', async () => {
    const errorsModule = await import('@openflare/errors').catch(() => null);

    expect(errorsModule).not.toBeNull();

    const { toApiError } = errorsModule as { toApiError: (error: Error) => ApiError };
    const error = new FencingError('Test error', 'TEST');
    const apiError = toApiError(error);

    expect(apiError).toHaveProperty('code');
    expect(apiError).toHaveProperty('message');
    expect(apiError).toHaveProperty('statusCode');
  });

  it('toApiError should handle RuntimeError', async () => {
    const errorsModule = await import('@openflare/errors').catch(() => null);

    expect(errorsModule).not.toBeNull();

    const { toApiError } = errorsModule as { toApiError: (error: Error) => ApiError };
    const error = new RuntimeError('Test error', 'TEST');
    const apiError = toApiError(error);

    expect(apiError).toHaveProperty('code');
    expect(apiError).toHaveProperty('message');
    expect(apiError).toHaveProperty('statusCode');
  });

  it('toApiError should handle unknown errors gracefully', async () => {
    const errorsModule = await import('@openflare/errors').catch(() => null);

    expect(errorsModule).not.toBeNull();

    const { toApiError } = errorsModule as { toApiError: (error: Error) => ApiError };
    const error = new Error('Unknown error');
    const apiError = toApiError(error);

    expect(apiError).toHaveProperty('code', 'INTERNAL_ERROR');
    expect(apiError).toHaveProperty('message', 'Unknown error');
    expect(apiError).toHaveProperty('statusCode', 500);
  });
});
