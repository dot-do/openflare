/**
 * Tests for timeout value validation
 *
 * Issue: openflare-2pj
 *
 * These tests verify that timeout configuration values are properly validated.
 * Invalid timeouts (negative, zero, too large, NaN, Infinity) should be rejected
 * with appropriate error messages.
 *
 * This is a RED test - it should FAIL initially because validation is not yet implemented.
 * The failure proves that validation is needed before these values are used.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { FencingManager, type FencingConfig, type LeaseConfig } from '../src/fencing/index.js';
import { IcebergAdapter, type IcebergConfig } from '../src/iceberg/index.js';
import { StatelessDOState, type StatelessDOStateOptions } from '../src/state/index.js';

/**
 * Helper to create a minimal valid FencingConfig
 */
function createBaseFencingConfig(): FencingConfig {
  return {
    endpoint: 'https://s3.example.com',
    bucket: 'test-bucket',
    accessKeyId: 'test-key',
    secretAccessKey: 'test-secret',
    instanceId: 'test-instance',
  };
}

/**
 * Helper to create a minimal valid IcebergConfig
 */
function createBaseIcebergConfig(): IcebergConfig {
  return {
    endpoint: 'https://s3.example.com',
    bucket: 'test-bucket',
    accessKeyId: 'test-key',
    secretAccessKey: 'test-secret',
  };
}

/**
 * Helper to create a mock IcebergAdapter for StatelessDOState tests
 */
function createMockIcebergAdapter(): IcebergAdapter {
  return new IcebergAdapter(createBaseIcebergConfig());
}

describe('Timeout Value Validation', () => {
  beforeEach(() => {
    // Clear any global state between tests
    FencingManager._clearGlobalLocks();
    IcebergAdapter._clearGlobalStorage();
  });

  describe('FencingManager - lockDurationMs validation', () => {
    it('should reject negative lockDurationMs', () => {
      const config: FencingConfig = {
        ...createBaseFencingConfig(),
        lockDurationMs: -1000,
      };

      expect(() => new FencingManager(config)).toThrow(/invalid.*timeout|invalid.*duration|must be positive/i);
    });

    it('should reject zero lockDurationMs', () => {
      const config: FencingConfig = {
        ...createBaseFencingConfig(),
        lockDurationMs: 0,
      };

      expect(() => new FencingManager(config)).toThrow(/invalid.*timeout|invalid.*duration|must be positive/i);
    });

    it('should reject NaN lockDurationMs', () => {
      const config: FencingConfig = {
        ...createBaseFencingConfig(),
        lockDurationMs: NaN,
      };

      expect(() => new FencingManager(config)).toThrow(/invalid.*timeout|invalid.*duration|must be.*number/i);
    });

    it('should reject Infinity lockDurationMs', () => {
      const config: FencingConfig = {
        ...createBaseFencingConfig(),
        lockDurationMs: Infinity,
      };

      expect(() => new FencingManager(config)).toThrow(/invalid.*timeout|invalid.*duration|must be finite/i);
    });

    it('should reject negative Infinity lockDurationMs', () => {
      const config: FencingConfig = {
        ...createBaseFencingConfig(),
        lockDurationMs: -Infinity,
      };

      expect(() => new FencingManager(config)).toThrow(/invalid.*timeout|invalid.*duration/i);
    });

    it('should reject excessively large lockDurationMs (> 24 hours)', () => {
      const config: FencingConfig = {
        ...createBaseFencingConfig(),
        lockDurationMs: 25 * 60 * 60 * 1000, // 25 hours
      };

      expect(() => new FencingManager(config)).toThrow(/invalid.*timeout|invalid.*duration|exceeds maximum|too large/i);
    });

    it('should accept valid lockDurationMs within reasonable range', () => {
      const config: FencingConfig = {
        ...createBaseFencingConfig(),
        lockDurationMs: 30000, // 30 seconds - reasonable value
      };

      // This should NOT throw
      const manager = new FencingManager(config);
      expect(manager).toBeDefined();
    });
  });

  describe('FencingManager - retryDelayMs validation', () => {
    it('should reject negative retryDelayMs', () => {
      const config: FencingConfig = {
        ...createBaseFencingConfig(),
        retryDelayMs: -100,
      };

      expect(() => new FencingManager(config)).toThrow(/invalid.*retry.*delay|must be positive/i);
    });

    it('should reject zero retryDelayMs', () => {
      const config: FencingConfig = {
        ...createBaseFencingConfig(),
        retryDelayMs: 0,
      };

      expect(() => new FencingManager(config)).toThrow(/invalid.*retry.*delay|must be positive/i);
    });

    it('should reject NaN retryDelayMs', () => {
      const config: FencingConfig = {
        ...createBaseFencingConfig(),
        retryDelayMs: NaN,
      };

      expect(() => new FencingManager(config)).toThrow(/invalid.*retry.*delay|must be.*number/i);
    });

    it('should accept valid retryDelayMs', () => {
      const config: FencingConfig = {
        ...createBaseFencingConfig(),
        retryDelayMs: 100, // 100ms - reasonable value
      };

      // This should NOT throw
      const manager = new FencingManager(config);
      expect(manager).toBeDefined();
    });
  });

  describe('FencingManager - maxRetries validation', () => {
    it('should reject negative maxRetries', () => {
      const config: FencingConfig = {
        ...createBaseFencingConfig(),
        maxRetries: -1,
      };

      expect(() => new FencingManager(config)).toThrow(/invalid.*maxRetries|must be.*non-negative|must be positive/i);
    });

    it('should reject NaN maxRetries', () => {
      const config: FencingConfig = {
        ...createBaseFencingConfig(),
        maxRetries: NaN,
      };

      expect(() => new FencingManager(config)).toThrow(/invalid.*maxRetries|must be.*number/i);
    });

    it('should reject non-integer maxRetries', () => {
      const config: FencingConfig = {
        ...createBaseFencingConfig(),
        maxRetries: 2.5,
      };

      expect(() => new FencingManager(config)).toThrow(/invalid.*maxRetries|must be.*integer/i);
    });

    it('should accept zero maxRetries (no retries)', () => {
      const config: FencingConfig = {
        ...createBaseFencingConfig(),
        maxRetries: 0,
      };

      // This should NOT throw - zero means no retries
      const manager = new FencingManager(config);
      expect(manager).toBeDefined();
    });
  });

  describe('FencingManager - LeaseConfig.renewalIntervalMs validation', () => {
    it('should reject negative renewalIntervalMs', () => {
      const leaseConfig: LeaseConfig = {
        autoRenew: true,
        renewalIntervalMs: -5000,
      };

      const config: FencingConfig = {
        ...createBaseFencingConfig(),
        lockDurationMs: 30000,
        leaseConfig,
      };

      expect(() => new FencingManager(config)).toThrow(/invalid.*renewal.*interval|must be positive/i);
    });

    it('should reject zero renewalIntervalMs', () => {
      const leaseConfig: LeaseConfig = {
        autoRenew: true,
        renewalIntervalMs: 0,
      };

      const config: FencingConfig = {
        ...createBaseFencingConfig(),
        lockDurationMs: 30000,
        leaseConfig,
      };

      expect(() => new FencingManager(config)).toThrow(/invalid.*renewal.*interval|must be positive/i);
    });

    it('should reject renewalIntervalMs greater than lockDurationMs', () => {
      // Renewal interval should be less than lock duration to ensure
      // renewal happens before lock expires
      const leaseConfig: LeaseConfig = {
        autoRenew: true,
        renewalIntervalMs: 60000, // 60 seconds
      };

      const config: FencingConfig = {
        ...createBaseFencingConfig(),
        lockDurationMs: 30000, // 30 seconds - less than renewal interval!
        leaseConfig,
      };

      expect(() => new FencingManager(config)).toThrow(/renewal.*interval.*must be less than.*lock.*duration|invalid.*lease.*config/i);
    });

    it('should accept valid renewalIntervalMs less than lockDurationMs', () => {
      const leaseConfig: LeaseConfig = {
        autoRenew: true,
        renewalIntervalMs: 10000, // 10 seconds
      };

      const config: FencingConfig = {
        ...createBaseFencingConfig(),
        lockDurationMs: 30000, // 30 seconds - greater than renewal interval
        leaseConfig,
      };

      // This should NOT throw
      const manager = new FencingManager(config);
      expect(manager).toBeDefined();
    });
  });

  describe('IcebergAdapter - retryDelayMs validation', () => {
    it('should reject negative retryDelayMs', () => {
      const config: IcebergConfig = {
        ...createBaseIcebergConfig(),
        retryDelayMs: -100,
      };

      expect(() => new IcebergAdapter(config)).toThrow(/invalid.*retry.*delay|must be positive/i);
    });

    it('should reject zero retryDelayMs', () => {
      const config: IcebergConfig = {
        ...createBaseIcebergConfig(),
        retryDelayMs: 0,
      };

      expect(() => new IcebergAdapter(config)).toThrow(/invalid.*retry.*delay|must be positive/i);
    });

    it('should reject NaN retryDelayMs', () => {
      const config: IcebergConfig = {
        ...createBaseIcebergConfig(),
        retryDelayMs: NaN,
      };

      expect(() => new IcebergAdapter(config)).toThrow(/invalid.*retry.*delay|must be.*number/i);
    });

    it('should accept valid retryDelayMs', () => {
      const config: IcebergConfig = {
        ...createBaseIcebergConfig(),
        retryDelayMs: 100, // 100ms - reasonable value
      };

      // This should NOT throw
      const adapter = new IcebergAdapter(config);
      expect(adapter).toBeDefined();
    });
  });

  describe('IcebergAdapter - maxRetries validation', () => {
    it('should reject negative maxRetries', () => {
      const config: IcebergConfig = {
        ...createBaseIcebergConfig(),
        maxRetries: -1,
      };

      expect(() => new IcebergAdapter(config)).toThrow(/invalid.*maxRetries|must be.*non-negative/i);
    });

    it('should reject NaN maxRetries', () => {
      const config: IcebergConfig = {
        ...createBaseIcebergConfig(),
        maxRetries: NaN,
      };

      expect(() => new IcebergAdapter(config)).toThrow(/invalid.*maxRetries|must be.*number/i);
    });

    it('should reject non-integer maxRetries', () => {
      const config: IcebergConfig = {
        ...createBaseIcebergConfig(),
        maxRetries: 1.5,
      };

      expect(() => new IcebergAdapter(config)).toThrow(/invalid.*maxRetries|must be.*integer/i);
    });
  });

  describe('StatelessDOState - checkpointIntervalMs validation', () => {
    it('should reject negative checkpointIntervalMs', () => {
      const options: StatelessDOStateOptions = {
        id: 'test-do',
        iceberg: createMockIcebergAdapter(),
        autoCheckpoint: true,
        checkpointIntervalMs: -60000,
      };

      expect(() => new StatelessDOState(options)).toThrow(/invalid.*checkpoint.*interval|must be positive/i);
    });

    it('should reject zero checkpointIntervalMs', () => {
      const options: StatelessDOStateOptions = {
        id: 'test-do',
        iceberg: createMockIcebergAdapter(),
        autoCheckpoint: true,
        checkpointIntervalMs: 0,
      };

      expect(() => new StatelessDOState(options)).toThrow(/invalid.*checkpoint.*interval|must be positive/i);
    });

    it('should reject NaN checkpointIntervalMs', () => {
      const options: StatelessDOStateOptions = {
        id: 'test-do',
        iceberg: createMockIcebergAdapter(),
        autoCheckpoint: true,
        checkpointIntervalMs: NaN,
      };

      expect(() => new StatelessDOState(options)).toThrow(/invalid.*checkpoint.*interval|must be.*number/i);
    });

    it('should reject very small checkpointIntervalMs (< 1 second)', () => {
      // Too frequent checkpointing could overwhelm the system
      const options: StatelessDOStateOptions = {
        id: 'test-do',
        iceberg: createMockIcebergAdapter(),
        autoCheckpoint: true,
        checkpointIntervalMs: 500, // 500ms is too frequent
      };

      expect(() => new StatelessDOState(options)).toThrow(/checkpoint.*interval.*too.*small|minimum.*checkpoint.*interval/i);
    });

    it('should accept valid checkpointIntervalMs', () => {
      const options: StatelessDOStateOptions = {
        id: 'test-do',
        iceberg: createMockIcebergAdapter(),
        autoCheckpoint: true,
        checkpointIntervalMs: 60000, // 60 seconds - reasonable value
      };

      // This should NOT throw
      const state = new StatelessDOState(options);
      expect(state).toBeDefined();
    });
  });

  describe('Cross-cutting timeout validation concerns', () => {
    it('should validate timeout values are finite numbers', () => {
      // All timeout configurations should reject Infinity
      expect(() => new FencingManager({
        ...createBaseFencingConfig(),
        lockDurationMs: Number.POSITIVE_INFINITY,
      })).toThrow();

      expect(() => new IcebergAdapter({
        ...createBaseIcebergConfig(),
        retryDelayMs: Number.POSITIVE_INFINITY,
      })).toThrow();
    });

    it('should validate timeout values are safe integers when applicable', () => {
      // maxRetries should be a safe integer
      expect(() => new FencingManager({
        ...createBaseFencingConfig(),
        maxRetries: Number.MAX_SAFE_INTEGER + 1,
      })).toThrow(/must be.*safe.*integer|invalid.*maxRetries/i);
    });

    it('should provide clear error messages for invalid timeouts', () => {
      try {
        new FencingManager({
          ...createBaseFencingConfig(),
          lockDurationMs: -1000,
        });
        // If we get here, validation is missing
        expect.fail('Expected an error to be thrown for negative lockDurationMs');
      } catch (error) {
        // The error message should be clear and helpful
        expect((error as Error).message).toMatch(/lockDurationMs|timeout|duration/i);
        expect((error as Error).message).toMatch(/positive|negative|invalid/i);
      }
    });
  });
});

describe('Timeout Validation Error Types', () => {
  /**
   * These tests verify that timeout validation errors use appropriate error types.
   * Validation errors should be thrown as standard Error or a specific ValidationError,
   * not as network/auth errors which could confuse error handling code.
   */

  it('should throw validation error (not network error) for invalid lockDurationMs', () => {
    try {
      new FencingManager({
        ...createBaseFencingConfig(),
        lockDurationMs: -1000,
      });
      expect.fail('Expected an error');
    } catch (error) {
      // Should NOT be a network error
      expect((error as Error).name).not.toBe('NetworkError');
      expect((error as Error).message).not.toMatch(/network|connection/i);
    }
  });

  it('should throw validation error (not auth error) for invalid retryDelayMs', () => {
    try {
      new IcebergAdapter({
        ...createBaseIcebergConfig(),
        retryDelayMs: NaN,
      });
      expect.fail('Expected an error');
    } catch (error) {
      // Should NOT be an auth error
      expect((error as Error).name).not.toBe('AuthenticationError');
      expect((error as Error).message).not.toMatch(/auth|credential/i);
    }
  });
});
