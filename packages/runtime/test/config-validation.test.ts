/**
 * @openflare/runtime configuration validation tests (RED phase)
 *
 * These tests verify that the RuntimeConfig validation system:
 * 1. Uses Zod schema for validation
 * 2. Validates required fields
 * 3. Provides helpful error messages
 * 4. Validates nested objects (iceberg, fencing configs)
 * 5. Coerces string numbers to numbers
 * 6. Has default values for optional fields
 * 7. validateConfig() function throws on invalid input
 *
 * Note: These tests are RED phase - they should FAIL until the implementation is complete.
 */

import { describe, it, expect } from 'vitest';
import type { RuntimeConfig } from '../src/index.js';

// These imports will fail until implementation is complete (RED phase)
// The validateConfig function and RuntimeConfigSchema don't exist yet
import { validateConfig, RuntimeConfigSchema } from '../src/config-validation.js';

// ============================================================================
// Test Data Helpers
// ============================================================================

const validConfig: RuntimeConfig = {
  instanceId: 'test-instance',
  iceberg: {
    endpoint: 'https://s3.amazonaws.com',
    bucket: 'test-bucket',
    accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
    secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
  },
  fencing: {
    lockDurationMs: 30000,
  },
  workerd: {
    workerdPath: '/usr/local/bin/workerd',
    configDir: './workerd-configs',
  },
  autoAcquireLock: true,
  autoPersist: true,
  checkpointIntervalMs: 60000,
};

// ============================================================================
// Schema Existence Tests
// ============================================================================

describe('RuntimeConfigSchema', () => {
  it('should exist as a Zod schema', () => {
    expect(RuntimeConfigSchema).toBeDefined();
    expect(RuntimeConfigSchema._def).toBeDefined(); // Zod schemas have _def property
  });

  it('should be a Zod object schema', () => {
    expect(RuntimeConfigSchema._def.typeName).toBe('ZodObject');
  });
});

// ============================================================================
// Required Fields Validation
// ============================================================================

describe('validateConfig - Required Fields', () => {
  it('should accept a valid configuration', () => {
    expect(() => validateConfig(validConfig)).not.toThrow();
  });

  it('should require iceberg configuration', () => {
    const invalidConfig = {
      instanceId: 'test',
      // iceberg is missing
    };

    expect(() => validateConfig(invalidConfig as any)).toThrow();
  });

  it('should require iceberg.endpoint', () => {
    const invalidConfig = {
      instanceId: 'test',
      iceberg: {
        bucket: 'test-bucket',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
        // endpoint is missing
      },
    };

    expect(() => validateConfig(invalidConfig as any)).toThrow();
  });

  it('should require iceberg.bucket', () => {
    const invalidConfig = {
      instanceId: 'test',
      iceberg: {
        endpoint: 'https://s3.amazonaws.com',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
        // bucket is missing
      },
    };

    expect(() => validateConfig(invalidConfig as any)).toThrow();
  });

  it('should require either accessKeyId/secretAccessKey or jwtToken', () => {
    const invalidConfig = {
      instanceId: 'test',
      iceberg: {
        endpoint: 'https://s3.amazonaws.com',
        bucket: 'test-bucket',
        // no auth credentials
      },
    };

    expect(() => validateConfig(invalidConfig as any)).toThrow();
  });

  it('should accept jwtToken as alternative to accessKeyId/secretAccessKey', () => {
    const configWithJwt = {
      instanceId: 'test',
      iceberg: {
        endpoint: 'https://s3.amazonaws.com',
        bucket: 'test-bucket',
        jwtToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
      },
    };

    expect(() => validateConfig(configWithJwt)).not.toThrow();
  });
});

// ============================================================================
// Error Message Quality
// ============================================================================

describe('validateConfig - Error Messages', () => {
  it('should provide helpful error message for missing iceberg config', () => {
    const invalidConfig = {
      instanceId: 'test',
    };

    try {
      validateConfig(invalidConfig as any);
      expect.fail('Should have thrown an error');
    } catch (error: any) {
      expect(error.message).toMatch(/iceberg/i);
      expect(error.message).toMatch(/required/i);
    }
  });

  it('should provide helpful error message for missing iceberg.bucket', () => {
    const invalidConfig = {
      instanceId: 'test',
      iceberg: {
        endpoint: 'https://s3.amazonaws.com',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
      },
    };

    try {
      validateConfig(invalidConfig as any);
      expect.fail('Should have thrown an error');
    } catch (error: any) {
      expect(error.message).toMatch(/bucket/i);
      expect(error.message).toMatch(/required/i);
    }
  });

  it('should provide helpful error message for invalid endpoint URL', () => {
    const invalidConfig = {
      instanceId: 'test',
      iceberg: {
        endpoint: 'not-a-valid-url',
        bucket: 'test-bucket',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
      },
    };

    try {
      validateConfig(invalidConfig as any);
      expect.fail('Should have thrown an error');
    } catch (error: any) {
      expect(error.message).toMatch(/endpoint/i);
      expect(error.message).toMatch(/url|invalid/i);
    }
  });

  it('should provide helpful error message for invalid type', () => {
    const invalidConfig = {
      instanceId: 'test',
      iceberg: {
        endpoint: 'https://s3.amazonaws.com',
        bucket: 123, // Should be string
        accessKeyId: 'key',
        secretAccessKey: 'secret',
      },
    };

    try {
      validateConfig(invalidConfig as any);
      expect.fail('Should have thrown an error');
    } catch (error: any) {
      expect(error.message).toMatch(/bucket/i);
      expect(error.message).toMatch(/string|type/i);
    }
  });
});

// ============================================================================
// Nested Object Validation
// ============================================================================

describe('validateConfig - Nested Objects', () => {
  it('should validate fencing configuration when provided', () => {
    const configWithFencing = {
      ...validConfig,
      fencing: {
        lockDurationMs: 30000,
        quorumSize: 3,
      },
    };

    expect(() => validateConfig(configWithFencing)).not.toThrow();
  });

  it('should reject invalid fencing.lockDurationMs type', () => {
    const invalidConfig = {
      ...validConfig,
      fencing: {
        lockDurationMs: 'not-a-number',
      },
    };

    expect(() => validateConfig(invalidConfig as any)).toThrow();
  });

  it('should reject negative lockDurationMs', () => {
    const invalidConfig = {
      ...validConfig,
      fencing: {
        lockDurationMs: -1000,
      },
    };

    expect(() => validateConfig(invalidConfig as any)).toThrow();
  });

  it('should validate workerd configuration when provided', () => {
    const configWithWorkerd = {
      ...validConfig,
      workerd: {
        workerdPath: '/usr/local/bin/workerd',
        configDir: './configs',
      },
    };

    expect(() => validateConfig(configWithWorkerd)).not.toThrow();
  });

  it('should reject invalid workerd configuration', () => {
    const invalidConfig = {
      ...validConfig,
      workerd: {
        workerdPath: 123, // Should be string
        configDir: './configs',
      },
    };

    expect(() => validateConfig(invalidConfig as any)).toThrow();
  });

  it('should validate nested iceberg configuration fields', () => {
    const configWithOptionalFields = {
      instanceId: 'test',
      iceberg: {
        endpoint: 'https://s3.amazonaws.com',
        bucket: 'test-bucket',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
        basePath: 'do-state/',
        region: 'us-west-2',
      },
    };

    expect(() => validateConfig(configWithOptionalFields)).not.toThrow();
  });
});

// ============================================================================
// Type Coercion
// ============================================================================

describe('validateConfig - Type Coercion', () => {
  it('should coerce string numbers to numbers for lockDurationMs', () => {
    const configWithStringNumber = {
      ...validConfig,
      fencing: {
        lockDurationMs: '30000' as any,
      },
    };

    const result = validateConfig(configWithStringNumber);
    expect(result.fencing?.lockDurationMs).toBe(30000);
    expect(typeof result.fencing?.lockDurationMs).toBe('number');
  });

  it('should coerce string numbers to numbers for checkpointIntervalMs', () => {
    const configWithStringNumber = {
      ...validConfig,
      checkpointIntervalMs: '60000' as any,
    };

    const result = validateConfig(configWithStringNumber);
    expect(result.checkpointIntervalMs).toBe(60000);
    expect(typeof result.checkpointIntervalMs).toBe('number');
  });

  it('should coerce string numbers to numbers for quorumSize', () => {
    const configWithStringNumber = {
      ...validConfig,
      fencing: {
        lockDurationMs: 30000,
        quorumSize: '3' as any,
      },
    };

    const result = validateConfig(configWithStringNumber);
    expect(result.fencing?.quorumSize).toBe(3);
    expect(typeof result.fencing?.quorumSize).toBe('number');
  });

  it('should not coerce invalid string values', () => {
    const invalidConfig = {
      ...validConfig,
      checkpointIntervalMs: 'not-a-number' as any,
    };

    expect(() => validateConfig(invalidConfig)).toThrow();
  });

  it('should coerce string booleans to booleans for autoAcquireLock', () => {
    const configWithStringBoolean = {
      ...validConfig,
      autoAcquireLock: 'true' as any,
    };

    const result = validateConfig(configWithStringBoolean);
    expect(result.autoAcquireLock).toBe(true);
    expect(typeof result.autoAcquireLock).toBe('boolean');
  });

  it('should coerce "false" string to false boolean', () => {
    const configWithStringBoolean = {
      ...validConfig,
      autoPersist: 'false' as any,
    };

    const result = validateConfig(configWithStringBoolean);
    expect(result.autoPersist).toBe(false);
    expect(typeof result.autoPersist).toBe('boolean');
  });
});

// ============================================================================
// Default Values
// ============================================================================

describe('validateConfig - Default Values', () => {
  it('should apply default value for autoAcquireLock', () => {
    const minimalConfig = {
      iceberg: {
        endpoint: 'https://s3.amazonaws.com',
        bucket: 'test-bucket',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
      },
    };

    const result = validateConfig(minimalConfig);
    expect(result.autoAcquireLock).toBe(true);
  });

  it('should apply default value for autoPersist', () => {
    const minimalConfig = {
      iceberg: {
        endpoint: 'https://s3.amazonaws.com',
        bucket: 'test-bucket',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
      },
    };

    const result = validateConfig(minimalConfig);
    expect(result.autoPersist).toBe(true);
  });

  it('should apply default value for checkpointIntervalMs', () => {
    const minimalConfig = {
      iceberg: {
        endpoint: 'https://s3.amazonaws.com',
        bucket: 'test-bucket',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
      },
    };

    const result = validateConfig(minimalConfig);
    expect(result.checkpointIntervalMs).toBe(60000);
  });

  it('should generate instanceId if not provided', () => {
    const minimalConfig = {
      iceberg: {
        endpoint: 'https://s3.amazonaws.com',
        bucket: 'test-bucket',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
      },
    };

    const result = validateConfig(minimalConfig);
    expect(result.instanceId).toBeDefined();
    expect(typeof result.instanceId).toBe('string');
    expect(result.instanceId.length).toBeGreaterThan(0);
  });

  it('should preserve explicitly provided values over defaults', () => {
    const configWithValues = {
      iceberg: {
        endpoint: 'https://s3.amazonaws.com',
        bucket: 'test-bucket',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
      },
      autoAcquireLock: false,
      autoPersist: false,
      checkpointIntervalMs: 30000,
      instanceId: 'custom-id',
    };

    const result = validateConfig(configWithValues);
    expect(result.autoAcquireLock).toBe(false);
    expect(result.autoPersist).toBe(false);
    expect(result.checkpointIntervalMs).toBe(30000);
    expect(result.instanceId).toBe('custom-id');
  });

  it('should apply default fencing.lockDurationMs when fencing is provided without it', () => {
    const configWithPartialFencing = {
      iceberg: {
        endpoint: 'https://s3.amazonaws.com',
        bucket: 'test-bucket',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
      },
      fencing: {
        quorumSize: 3,
      },
    };

    const result = validateConfig(configWithPartialFencing);
    expect(result.fencing?.lockDurationMs).toBeDefined();
    expect(typeof result.fencing?.lockDurationMs).toBe('number');
    expect(result.fencing!.lockDurationMs).toBeGreaterThan(0);
  });
});

// ============================================================================
// Invalid Input Handling
// ============================================================================

describe('validateConfig - Invalid Input Handling', () => {
  it('should throw on null input', () => {
    expect(() => validateConfig(null as any)).toThrow();
  });

  it('should throw on undefined input', () => {
    expect(() => validateConfig(undefined as any)).toThrow();
  });

  it('should throw on empty object', () => {
    expect(() => validateConfig({} as any)).toThrow();
  });

  it('should throw on non-object input', () => {
    expect(() => validateConfig('not an object' as any)).toThrow();
  });

  it('should throw on array input', () => {
    expect(() => validateConfig([] as any)).toThrow();
  });

  it('should reject extra unknown properties (strict mode)', () => {
    const configWithExtra = {
      ...validConfig,
      unknownProperty: 'should-not-be-here',
    };

    // Zod's default behavior allows extra properties, but we should configure strict mode
    // This test validates that the schema is configured to reject unknowns
    expect(() => validateConfig(configWithExtra as any)).toThrow();
  });
});

// ============================================================================
// Edge Cases and Complex Scenarios
// ============================================================================

describe('validateConfig - Edge Cases', () => {
  it('should handle very long strings in configuration', () => {
    const configWithLongStrings = {
      instanceId: 'x'.repeat(1000),
      iceberg: {
        endpoint: 'https://s3.amazonaws.com',
        bucket: 'test-bucket',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
      },
    };

    expect(() => validateConfig(configWithLongStrings)).not.toThrow();
  });

  it('should validate endpoint URL format strictly', () => {
    const invalidEndpoints = [
      'http://localhost', // http not https
      'ftp://example.com',
      'not-a-url',
      '',
      '   ',
    ];

    for (const endpoint of invalidEndpoints) {
      const config = {
        iceberg: {
          endpoint,
          bucket: 'test-bucket',
          accessKeyId: 'key',
          secretAccessKey: 'secret',
        },
      };

      expect(() => validateConfig(config as any)).toThrow();
    }
  });

  it('should accept valid HTTPS endpoints', () => {
    const validEndpoints = [
      'https://s3.amazonaws.com',
      'https://storage.googleapis.com',
      'https://localhost:9000',
      'https://my-bucket.r2.cloudflarestorage.com',
    ];

    for (const endpoint of validEndpoints) {
      const config = {
        iceberg: {
          endpoint,
          bucket: 'test-bucket',
          accessKeyId: 'key',
          secretAccessKey: 'secret',
        },
      };

      expect(() => validateConfig(config)).not.toThrow();
    }
  });

  it('should validate workerdPath as non-empty string', () => {
    const invalidConfig = {
      ...validConfig,
      workerd: {
        workerdPath: '',
        configDir: './configs',
      },
    };

    expect(() => validateConfig(invalidConfig)).toThrow();
  });

  it('should validate checkpointIntervalMs as positive number', () => {
    const invalidConfigs = [
      { ...validConfig, checkpointIntervalMs: -1 },
      { ...validConfig, checkpointIntervalMs: 0 },
    ];

    for (const config of invalidConfigs) {
      expect(() => validateConfig(config)).toThrow();
    }
  });

  it('should accept reasonable checkpoint intervals', () => {
    const validIntervals = [1000, 5000, 30000, 60000, 300000];

    for (const interval of validIntervals) {
      const config = {
        ...validConfig,
        checkpointIntervalMs: interval,
      };

      expect(() => validateConfig(config)).not.toThrow();
    }
  });
});

// ============================================================================
// Return Value Validation
// ============================================================================

describe('validateConfig - Return Value', () => {
  it('should return a validated config object', () => {
    const result = validateConfig(validConfig);
    expect(result).toBeDefined();
    expect(typeof result).toBe('object');
  });

  it('should return config with all properties intact', () => {
    const result = validateConfig(validConfig);
    expect(result.instanceId).toBe(validConfig.instanceId);
    expect(result.iceberg).toEqual(validConfig.iceberg);
    expect(result.fencing).toEqual(validConfig.fencing);
    expect(result.workerd).toEqual(validConfig.workerd);
    expect(result.autoAcquireLock).toBe(validConfig.autoAcquireLock);
    expect(result.autoPersist).toBe(validConfig.autoPersist);
    expect(result.checkpointIntervalMs).toBe(validConfig.checkpointIntervalMs);
  });

  it('should return a new object (not mutating input)', () => {
    const inputConfig = { ...validConfig };
    const result = validateConfig(inputConfig);

    // Should be a different object reference
    expect(result).not.toBe(inputConfig);
  });

  it('should properly type the return value', () => {
    const result = validateConfig(validConfig);

    // TypeScript compile-time check - ensure result matches RuntimeConfig
    const typedConfig: RuntimeConfig = result;
    expect(typedConfig).toBeDefined();
  });
});
