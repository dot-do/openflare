/**
 * RED Phase Tests - Error Hierarchy Conformance
 *
 * These tests verify that error handling is standardized across all OpenFlare packages.
 * Tests are designed to FAIL until a unified error hierarchy is implemented.
 *
 * Issue: openflare-ihqi - [RED] Add error hierarchy conformance tests
 *
 * Current State:
 * - Multiple base error classes exist (OpenFlareError, DomainError, RuntimeError, IcebergError, etc.)
 * - Inconsistent error properties across packages
 * - No standardized error code naming convention
 * - Missing type guards for error handling
 * - No consistent serialization format
 *
 * Expected State:
 * - Single base OpenFlareError class used by all packages
 * - All errors have consistent properties: code, message, cause, details
 * - Error codes follow PACKAGE_ERROR_TYPE naming convention
 * - Type guard isOpenFlareError() exists
 * - Errors serialize consistently for API responses
 */

import { describe, it, expect } from 'vitest';

// ============================================================================
// Test 1: Base OpenFlareError class exists and is properly exported
// ============================================================================

describe('[RED] Base OpenFlareError class', () => {
  it('should export OpenFlareError from @openflare/errors package', async () => {
    // EXPECTED: A dedicated @openflare/errors package exports the base error class
    const errorsModule = await import('@openflare/errors').catch(() => null);

    expect(errorsModule).not.toBeNull();
    expect(errorsModule?.OpenFlareError).toBeDefined();
    expect(typeof errorsModule?.OpenFlareError).toBe('function');
  });

  it('should have consistent error properties', async () => {
    // EXPECTED: Base error class has code, message, cause, details, httpStatus
    const { OpenFlareError } = await import('@openflare/errors');

    const error = new OpenFlareError('Test error', 'TEST_ERROR', {
      details: { field: 'test' },
      cause: new Error('Underlying cause'),
      httpStatus: 400
    });

    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe('TEST_ERROR');
    expect(error.message).toBe('Test error');
    expect(error.details).toEqual({ field: 'test' });
    expect(error.cause).toBeInstanceOf(Error);
    expect(error.httpStatus).toBe(400);
  });

  it('should support optional cause and details', async () => {
    // EXPECTED: Errors can be created without cause or details
    const { OpenFlareError } = await import('@openflare/errors');

    const error = new OpenFlareError('Simple error', 'SIMPLE_ERROR');

    expect(error.code).toBe('SIMPLE_ERROR');
    expect(error.message).toBe('Simple error');
    expect(error.details).toBeUndefined();
    expect(error.cause).toBeUndefined();
  });

  it('should maintain proper stack trace', async () => {
    // EXPECTED: Stack traces point to actual error location
    const { OpenFlareError } = await import('@openflare/errors');

    const error = new OpenFlareError('Stack test', 'STACK_TEST');

    expect(error.stack).toBeDefined();
    expect(error.stack).toContain('error-hierarchy.test');
  });
});

// ============================================================================
// Test 2: All packages use OpenFlareError subclasses
// ============================================================================

describe('[RED] Package error classes extend OpenFlareError', () => {
  it('@openflare/do errors should extend OpenFlareError', async () => {
    const doModule = await import('@openflare/do');
    const { OpenFlareError } = await import('@openflare/errors');

    // Test Iceberg errors
    const icebergError = new doModule.IcebergError('Test', 'TEST');
    expect(icebergError).toBeInstanceOf(OpenFlareError);
    expect(icebergError.code).toBeDefined();

    const networkError = new doModule.NetworkError('Network failed');
    expect(networkError).toBeInstanceOf(OpenFlareError);

    // Test Fencing errors
    const fencingError = new doModule.FencingError('Fencing test', 'TEST');
    expect(fencingError).toBeInstanceOf(OpenFlareError);

    const lockError = new doModule.LockContentionError('Lock contention');
    expect(lockError).toBeInstanceOf(OpenFlareError);

    // Test WAL errors
    const walError = new doModule.WALError('WAL test', 'TEST');
    expect(walError).toBeInstanceOf(OpenFlareError);

    const corruptionError = new doModule.LogCorruptionError('Corruption', 0);
    expect(corruptionError).toBeInstanceOf(OpenFlareError);
  });

  it('@openflare/runtime errors should extend OpenFlareError', async () => {
    const runtimeModule = await import('@openflare/runtime');
    const { OpenFlareError } = await import('@openflare/errors');

    const runtimeError = new runtimeModule.RuntimeError('Test', 'TEST');
    expect(runtimeError).toBeInstanceOf(OpenFlareError);

    const notFoundError = new runtimeModule.DONotFoundError('test-id');
    expect(notFoundError).toBeInstanceOf(OpenFlareError);

    const notInitializedError = new runtimeModule.NotInitializedError();
    expect(notInitializedError).toBeInstanceOf(OpenFlareError);

    const persistenceError = new runtimeModule.PersistenceError('Persistence failed');
    expect(persistenceError).toBeInstanceOf(OpenFlareError);
  });

  it('@openflare/tunnel errors should extend OpenFlareError', async () => {
    const tunnelModule = await import('@openflare/tunnel');
    const { OpenFlareError } = await import('@openflare/errors');

    const tunnelError = new tunnelModule.TunnelError(
      'Tunnel error',
      'CONNECTION_FAILED',
      'ngrok'
    );
    expect(tunnelError).toBeInstanceOf(OpenFlareError);
  });

  it('@openflare/dev errors should extend OpenFlareError', async () => {
    const devModule = await import('@openflare/dev');
    const { OpenFlareError } = await import('@openflare/errors');

    const authError = new devModule.AuthenticationError('Auth failed');
    expect(authError).toBeInstanceOf(OpenFlareError);

    const configError = new devModule.ConfigurationError('Config missing');
    expect(configError).toBeInstanceOf(OpenFlareError);

    const deploymentError = new devModule.DeploymentError('Deploy failed');
    expect(deploymentError).toBeInstanceOf(OpenFlareError);

    const networkError = new devModule.NetworkError('Network error');
    expect(networkError).toBeInstanceOf(OpenFlareError);

    const validationError = new devModule.ValidationError('Validation failed');
    expect(validationError).toBeInstanceOf(OpenFlareError);
  });
});

// ============================================================================
// Test 3: Errors have consistent properties
// ============================================================================

describe('[RED] Error properties consistency', () => {
  it('all errors should have code property', async () => {
    const doModule = await import('@openflare/do');
    const runtimeModule = await import('@openflare/runtime');
    const tunnelModule = await import('@openflare/tunnel');

    const errors = [
      new doModule.IcebergError('Test', 'TEST_CODE'),
      new doModule.NetworkError('Network'),
      new doModule.FencingError('Fencing', 'FENCING_TEST'),
      new runtimeModule.RuntimeError('Runtime', 'RUNTIME_TEST'),
      new runtimeModule.DONotFoundError('test-id'),
      new tunnelModule.TunnelError('Tunnel', 'CONNECTION_FAILED', 'ngrok'),
    ];

    for (const error of errors) {
      expect(error.code).toBeDefined();
      expect(typeof error.code).toBe('string');
      expect(error.code.length).toBeGreaterThan(0);
    }
  });

  it('all errors should have message property', async () => {
    const doModule = await import('@openflare/do');
    const runtimeModule = await import('@openflare/runtime');

    const errors = [
      new doModule.IcebergError('Test message', 'TEST'),
      new doModule.NetworkError('Network message'),
      new runtimeModule.RuntimeError('Runtime message', 'TEST'),
      new runtimeModule.DONotFoundError('test-id'),
    ];

    for (const error of errors) {
      expect(error.message).toBeDefined();
      expect(typeof error.message).toBe('string');
      expect(error.message.length).toBeGreaterThan(0);
    }
  });

  it('all errors should support optional cause property', async () => {
    const doModule = await import('@openflare/do');
    const runtimeModule = await import('@openflare/runtime');

    const originalError = new Error('Original error');

    // Test errors that accept cause
    const icebergError = new doModule.IcebergError('Test', 'TEST', {
      cause: originalError
    });
    expect(icebergError.cause).toBe(originalError);

    const runtimeError = new runtimeModule.PersistenceError(
      'Persistence failed',
      originalError
    );
    expect(runtimeError.cause).toBe(originalError);
  });

  it('all errors should support optional details property', async () => {
    const doModule = await import('@openflare/do');
    const { OpenFlareError } = await import('@openflare/errors');

    const details = { field: 'test', value: 123 };
    const error = new OpenFlareError('Test', 'TEST', { details });

    expect(error.details).toEqual(details);
  });

  it('all errors should have httpStatus property or default', async () => {
    const doModule = await import('@openflare/do');
    const runtimeModule = await import('@openflare/runtime');

    const errors = [
      new doModule.IcebergError('Test', 'TEST'),
      new doModule.NetworkError('Network'),
      new runtimeModule.RuntimeError('Runtime', 'TEST'),
      new runtimeModule.NotInitializedError(),
    ];

    for (const error of errors) {
      // Should have httpStatus or inherit from base class
      expect(
        'httpStatus' in error || 'toApiError' in error
      ).toBe(true);
    }
  });
});

// ============================================================================
// Test 4: Error codes follow naming convention (PACKAGE_ERROR_TYPE)
// ============================================================================

describe('[RED] Error code naming convention', () => {
  it('error codes should follow PACKAGE_ERROR_TYPE pattern', async () => {
    const doModule = await import('@openflare/do');
    const runtimeModule = await import('@openflare/runtime');
    const tunnelModule = await import('@openflare/tunnel');

    // Test DO package errors follow DO_* convention
    const icebergError = new doModule.IcebergError('Test', 'ICEBERG_NETWORK_ERROR');
    expect(icebergError.code).toMatch(/^[A-Z]+_[A-Z_]+$/);
    expect(icebergError.code).toContain('_');

    const fencingError = new doModule.FencingError('Test', 'FENCING_LOCK_CONTENTION');
    expect(fencingError.code).toMatch(/^[A-Z]+_[A-Z_]+$/);

    // Test Runtime package errors follow RUNTIME_* convention
    const runtimeError = new runtimeModule.RuntimeError('Test', 'RUNTIME_ERROR');
    expect(runtimeError.code).toMatch(/^RUNTIME_[A-Z_]+$/);

    const notFoundError = new runtimeModule.DONotFoundError('test-id');
    expect(notFoundError.code).toMatch(/^RUNTIME_[A-Z_]+$/);

    // Test Tunnel package errors follow TUNNEL_* convention
    const tunnelError = new tunnelModule.TunnelError(
      'Test',
      'TUNNEL_CONNECTION_FAILED',
      'ngrok'
    );
    expect(tunnelError.code).toMatch(/^TUNNEL_[A-Z_]+$/);
  });

  it('error codes should not contain lowercase letters', async () => {
    const { OpenFlareError } = await import('@openflare/errors');
    const error = new OpenFlareError('Test', 'TEST_ERROR_CODE');

    expect(error.code).toBe(error.code.toUpperCase());
    expect(error.code).not.toMatch(/[a-z]/);
  });

  it('error codes should not contain special characters except underscore', async () => {
    const { OpenFlareError } = await import('@openflare/errors');
    const error = new OpenFlareError('Test', 'VALID_ERROR_CODE');

    expect(error.code).toMatch(/^[A-Z_]+$/);
  });

  it('shared error types should have consistent codes across packages', async () => {
    const doModule = await import('@openflare/do');
    const devModule = await import('@openflare/dev');

    // NetworkError in different packages should have consistent pattern
    const doNetworkError = new doModule.NetworkError('DO network error');
    const devNetworkError = new devModule.NetworkError('Dev network error');

    // Both should contain NETWORK in their code
    expect(doNetworkError.code).toContain('NETWORK');
    expect(devNetworkError.code).toContain('NETWORK');

    // ValidationError in different packages should have consistent pattern
    const doValidationError = new doModule.ValidationError('DO validation');
    const devValidationError = new devModule.ValidationError('Dev validation');

    expect(doValidationError.code).toContain('VALIDATION');
    expect(devValidationError.code).toContain('VALIDATION');
  });
});

// ============================================================================
// Test 5: Errors are properly typed for catch blocks
// ============================================================================

describe('[RED] Error typing for catch blocks', () => {
  it('should support type-safe error catching', async () => {
    const { OpenFlareError } = await import('@openflare/errors');
    const doModule = await import('@openflare/do');

    try {
      throw new doModule.IcebergError('Test error', 'ICEBERG_TEST');
    } catch (error) {
      // Type guard should work
      if (error instanceof OpenFlareError) {
        expect(error.code).toBe('ICEBERG_TEST');
        expect(error.message).toBe('Test error');
      } else {
        throw new Error('Error should be instanceof OpenFlareError');
      }
    }
  });

  it('should support discriminated union types', async () => {
    const { OpenFlareError } = await import('@openflare/errors');
    const doModule = await import('@openflare/do');

    try {
      throw new doModule.NetworkError('Network failed');
    } catch (error) {
      if (error instanceof doModule.NetworkError) {
        // Should have network-specific properties
        expect(error.code).toContain('NETWORK');
      } else if (error instanceof OpenFlareError) {
        // Generic OpenFlareError handler
        expect(error.code).toBeDefined();
      }
    }
  });

  it('should preserve error hierarchy in catch blocks', async () => {
    const doModule = await import('@openflare/do');
    const { OpenFlareError } = await import('@openflare/errors');

    try {
      throw new doModule.DataCorruptionError('Data corrupted');
    } catch (error) {
      // Should match specific error class first
      expect(error instanceof doModule.DataCorruptionError).toBe(true);
      expect(error instanceof doModule.IcebergError).toBe(true);
      expect(error instanceof OpenFlareError).toBe(true);
      expect(error instanceof Error).toBe(true);
    }
  });
});

// ============================================================================
// Test 6: isOpenFlareError() type guard exists
// ============================================================================

describe('[RED] Type guard function', () => {
  it('should export isOpenFlareError type guard', async () => {
    const errorsModule = await import('@openflare/errors');

    expect(errorsModule.isOpenFlareError).toBeDefined();
    expect(typeof errorsModule.isOpenFlareError).toBe('function');
  });

  it('should correctly identify OpenFlareError instances', async () => {
    const { OpenFlareError, isOpenFlareError } = await import('@openflare/errors');
    const doModule = await import('@openflare/do');

    const openflareError = new OpenFlareError('Test', 'TEST');
    const icebergError = new doModule.IcebergError('Iceberg test', 'TEST');
    const standardError = new Error('Standard error');

    expect(isOpenFlareError(openflareError)).toBe(true);
    expect(isOpenFlareError(icebergError)).toBe(true);
    expect(isOpenFlareError(standardError)).toBe(false);
    expect(isOpenFlareError(null)).toBe(false);
    expect(isOpenFlareError(undefined)).toBe(false);
    expect(isOpenFlareError('string')).toBe(false);
  });

  it('should narrow type in if statements', async () => {
    const { OpenFlareError, isOpenFlareError } = await import('@openflare/errors');

    const error: unknown = new OpenFlareError('Test', 'TEST', {
      details: { field: 'test' }
    });

    if (isOpenFlareError(error)) {
      // TypeScript should allow accessing OpenFlareError properties
      expect(error.code).toBe('TEST');
      expect(error.details?.field).toBe('test');
    } else {
      throw new Error('Type guard should return true');
    }
  });

  it('should work with errors from all packages', async () => {
    const { isOpenFlareError } = await import('@openflare/errors');
    const doModule = await import('@openflare/do');
    const runtimeModule = await import('@openflare/runtime');
    const tunnelModule = await import('@openflare/tunnel');

    const errors = [
      new doModule.IcebergError('Test', 'TEST'),
      new doModule.FencingError('Test', 'TEST'),
      new runtimeModule.RuntimeError('Test', 'TEST'),
      new tunnelModule.TunnelError('Test', 'CONNECTION_FAILED', 'ngrok'),
    ];

    for (const error of errors) {
      expect(isOpenFlareError(error)).toBe(true);
    }
  });
});

// ============================================================================
// Test 7: Error serialization for API responses
// ============================================================================

describe('[RED] Error serialization', () => {
  it('should serialize to API error format', async () => {
    const { OpenFlareError } = await import('@openflare/errors');

    const error = new OpenFlareError('Test error', 'TEST_ERROR', {
      details: { field: 'test', value: 123 },
      httpStatus: 400
    });

    const serialized = error.toApiError();

    expect(serialized).toEqual({
      code: 'TEST_ERROR',
      message: 'Test error',
      httpStatus: 400,
      details: { field: 'test', value: 123 }
    });
  });

  it('should serialize without optional fields', async () => {
    const { OpenFlareError } = await import('@openflare/errors');

    const error = new OpenFlareError('Simple error', 'SIMPLE_ERROR');
    const serialized = error.toApiError();

    expect(serialized).toEqual({
      code: 'SIMPLE_ERROR',
      message: 'Simple error',
      httpStatus: 500, // Default status
    });
    expect(serialized.details).toBeUndefined();
  });

  it('should serialize errors from all packages consistently', async () => {
    const doModule = await import('@openflare/do');
    const runtimeModule = await import('@openflare/runtime');

    const errors = [
      new doModule.IcebergError('Iceberg error', 'ICEBERG_ERROR'),
      new doModule.NetworkError('Network error'),
      new runtimeModule.RuntimeError('Runtime error', 'RUNTIME_ERROR'),
      new runtimeModule.NotInitializedError(),
    ];

    for (const error of errors) {
      const serialized = error.toApiError();

      expect(serialized).toHaveProperty('code');
      expect(serialized).toHaveProperty('message');
      expect(serialized).toHaveProperty('httpStatus');
      expect(typeof serialized.code).toBe('string');
      expect(typeof serialized.message).toBe('string');
      expect(typeof serialized.httpStatus).toBe('number');
    }
  });

  it('should not expose sensitive information in serialization', async () => {
    const { OpenFlareError } = await import('@openflare/errors');

    const error = new OpenFlareError('Database error', 'DB_ERROR', {
      details: {
        connectionString: 'postgresql://user:password@host/db'
      }
    });

    const serialized = error.toApiError();

    // Stack trace should not be included
    expect(serialized).not.toHaveProperty('stack');
    // Cause should not be automatically included
    expect(serialized).not.toHaveProperty('cause');
  });

  it('should support custom serialization for specific error types', async () => {
    const doModule = await import('@openflare/do');

    const lockError = new doModule.LockContentionError('Lock contention detected');
    const serialized = lockError.toApiError();

    expect(serialized.code).toBeDefined();
    expect(serialized.message).toBe('Lock contention detected');
    expect(serialized.httpStatus).toBeDefined();
  });

  it('should include httpStatus based on error code', async () => {
    const { OpenFlareError } = await import('@openflare/errors');

    const notFoundError = new OpenFlareError('Not found', 'NOT_FOUND');
    const validationError = new OpenFlareError('Invalid input', 'VALIDATION_ERROR');
    const internalError = new OpenFlareError('Internal error', 'INTERNAL_ERROR');

    expect(notFoundError.toApiError().httpStatus).toBe(404);
    expect(validationError.toApiError().httpStatus).toBe(400);
    expect(internalError.toApiError().httpStatus).toBe(500);
  });

  it('should serialize error chains', async () => {
    const { OpenFlareError } = await import('@openflare/errors');

    const rootCause = new Error('Root cause');
    const middleError = new OpenFlareError('Middle error', 'MIDDLE_ERROR', {
      cause: rootCause
    });
    const topError = new OpenFlareError('Top error', 'TOP_ERROR', {
      cause: middleError
    });

    const serialized = topError.toApiError();

    expect(serialized.code).toBe('TOP_ERROR');
    // Should optionally include cause chain if configured
    if (serialized.details?.cause) {
      expect(serialized.details.cause).toBeDefined();
    }
  });
});

// ============================================================================
// Test 8: Error factory functions for common patterns
// ============================================================================

describe('[RED] Error factory functions', () => {
  it('should export factory functions for common errors', async () => {
    const errorsModule = await import('@openflare/errors');

    expect(errorsModule.createNotFoundError).toBeDefined();
    expect(errorsModule.createValidationError).toBeDefined();
    expect(errorsModule.createAuthenticationError).toBeDefined();
    expect(errorsModule.createInternalError).toBeDefined();
  });

  it('factory functions should create properly typed errors', async () => {
    const { createNotFoundError, OpenFlareError } = await import('@openflare/errors');

    const error = createNotFoundError('Resource', 'user-123');

    expect(error).toBeInstanceOf(OpenFlareError);
    expect(error.code).toBe('NOT_FOUND');
    expect(error.message).toContain('user-123');
    expect(error.httpStatus).toBe(404);
  });

  it('should support creating errors with details', async () => {
    const { createValidationError } = await import('@openflare/errors');

    const error = createValidationError('Invalid email', {
      field: 'email',
      value: 'invalid-email',
      rule: 'email_format'
    });

    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.details).toEqual({
      field: 'email',
      value: 'invalid-email',
      rule: 'email_format'
    });
    expect(error.httpStatus).toBe(400);
  });

  it('should support creating errors with cause', async () => {
    const { createInternalError } = await import('@openflare/errors');

    const originalError = new Error('Database connection failed');
    const error = createInternalError('Failed to fetch user', originalError);

    expect(error.code).toBe('INTERNAL_ERROR');
    expect(error.cause).toBe(originalError);
    expect(error.httpStatus).toBe(500);
  });
});

// ============================================================================
// Test 9: Error code registry and validation
// ============================================================================

describe('[RED] Error code registry', () => {
  it('should export a registry of all error codes', async () => {
    const errorsModule = await import('@openflare/errors');

    expect(errorsModule.ErrorCodes).toBeDefined();
    expect(typeof errorsModule.ErrorCodes).toBe('object');
  });

  it('error code registry should contain codes from all packages', async () => {
    const { ErrorCodes } = await import('@openflare/errors');

    // Should have DO package codes
    expect(ErrorCodes.ICEBERG_NETWORK_ERROR).toBeDefined();
    expect(ErrorCodes.FENCING_LOCK_CONTENTION).toBeDefined();
    expect(ErrorCodes.WAL_CORRUPTION).toBeDefined();

    // Should have Runtime package codes
    expect(ErrorCodes.RUNTIME_NOT_INITIALIZED).toBeDefined();
    expect(ErrorCodes.RUNTIME_DO_NOT_FOUND).toBeDefined();

    // Should have Tunnel package codes
    expect(ErrorCodes.TUNNEL_CONNECTION_FAILED).toBeDefined();
    expect(ErrorCodes.TUNNEL_AUTH_FAILED).toBeDefined();

    // Should have common codes
    expect(ErrorCodes.NOT_FOUND).toBeDefined();
    expect(ErrorCodes.VALIDATION_ERROR).toBeDefined();
    expect(ErrorCodes.INTERNAL_ERROR).toBeDefined();
  });

  it('should validate error codes at runtime', async () => {
    const { ErrorCodes, isValidErrorCode } = await import('@openflare/errors');

    expect(isValidErrorCode('ICEBERG_NETWORK_ERROR')).toBe(true);
    expect(isValidErrorCode('INVALID_CODE')).toBe(false);
    expect(isValidErrorCode('')).toBe(false);
  });

  it('should provide error code metadata', async () => {
    const { ErrorCodes, getErrorCodeMetadata } = await import('@openflare/errors');

    const metadata = getErrorCodeMetadata('ICEBERG_NETWORK_ERROR');

    expect(metadata).toBeDefined();
    expect(metadata.code).toBe('ICEBERG_NETWORK_ERROR');
    expect(metadata.httpStatus).toBe(503);
    expect(metadata.package).toBe('@openflare/do');
    expect(metadata.description).toBeDefined();
  });
});

// ============================================================================
// Test 10: Error handling utilities
// ============================================================================

describe('[RED] Error handling utilities', () => {
  it('should export error wrapping utility', async () => {
    const { wrapError } = await import('@openflare/errors');

    const originalError = new Error('Original error');
    const wrapped = wrapError(originalError, 'WRAPPER_ERROR', 'Failed to process request');

    expect(wrapped.code).toBe('WRAPPER_ERROR');
    expect(wrapped.message).toBe('Failed to process request');
    expect(wrapped.cause).toBe(originalError);
  });

  it('should export error formatting utility', async () => {
    const { formatError } = await import('@openflare/errors');
    const { OpenFlareError } = await import('@openflare/errors');

    const error = new OpenFlareError('Test error', 'TEST_ERROR', {
      details: { field: 'test' }
    });

    const formatted = formatError(error);

    expect(typeof formatted).toBe('string');
    expect(formatted).toContain('TEST_ERROR');
    expect(formatted).toContain('Test error');
  });

  it('should export error logging utility', async () => {
    const { logError } = await import('@openflare/errors');
    const { OpenFlareError } = await import('@openflare/errors');

    const error = new OpenFlareError('Test error', 'TEST_ERROR');
    const logged: string[] = [];

    logError(error, (msg: string) => logged.push(msg));

    expect(logged.length).toBeGreaterThan(0);
    expect(logged[0]).toContain('TEST_ERROR');
  });

  it('should export error comparison utility', async () => {
    const { isSameErrorType } = await import('@openflare/errors');
    const doModule = await import('@openflare/do');

    const error1 = new doModule.IcebergError('Error 1', 'ICEBERG_TEST');
    const error2 = new doModule.IcebergError('Error 2', 'ICEBERG_TEST');
    const error3 = new doModule.NetworkError('Error 3');

    expect(isSameErrorType(error1, error2)).toBe(true);
    expect(isSameErrorType(error1, error3)).toBe(false);
  });
});
