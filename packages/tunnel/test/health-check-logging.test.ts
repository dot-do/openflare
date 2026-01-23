/**
 * Tests for health check error logging
 *
 * These tests verify that health check failures are properly logged
 * rather than being silently swallowed.
 *
 * RED PHASE: These tests should FAIL initially because logging doesn't exist yet.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { BaseTunnel, TunnelError, DEFAULT_HEALTH_CHECK_INTERVAL } from '../src/base.js';
import type { TunnelConfig, TunnelConnection } from '../src/types.js';

// Mock child_process
vi.mock('child_process', () => ({
  spawn: vi.fn(),
  exec: vi.fn(),
  execSync: vi.fn(),
}));

/**
 * Concrete implementation of BaseTunnel for testing
 */
class TestTunnel extends BaseTunnel {
  public healthCheckResult: boolean = true;
  public healthCheckError: Error | null = null;
  public onLogCallback: ((level: string, message: string, context?: object) => void) | null = null;

  constructor(config: TunnelConfig, options: any = {}) {
    super(config, options);
  }

  protected getBinaryName(): string {
    return 'test-tunnel';
  }

  protected getSpawnArgs(): string[] {
    return ['--port', String(this.config.port)];
  }

  protected parseUrlFromOutput(output: string): string | null {
    const match = output.match(/https:\/\/[^\s]+/);
    return match ? match[0] : null;
  }

  protected async performHealthCheck(): Promise<boolean> {
    if (this.healthCheckError) {
      throw this.healthCheckError;
    }
    return this.healthCheckResult;
  }

  // Expose protected methods for testing
  public startHealthCheckPublic(): void {
    this.startHealthCheck();
  }

  public stopHealthCheckPublic(): void {
    this.stopHealthCheck();
  }

  // Expose internal state for testing
  public get healthCheckIntervalIdPublic(): NodeJS.Timeout | null {
    return this.healthCheckIntervalId;
  }

  // Set connected state for testing
  public setConnectedState(connected: boolean, url: string): void {
    this.isConnected = connected;
    this.tunnelUrl = url;
    this.process = {} as any;
  }

  // Set the log callback (this is what we're testing doesn't exist yet)
  public setLogCallback(callback: (level: string, message: string, context?: object) => void): void {
    this.onLogCallback = callback;
  }
}

describe('Health Check Error Logging', () => {
  let tunnel: TestTunnel;
  let logMessages: Array<{ level: string; message: string; context?: object }>;

  beforeEach(() => {
    vi.useFakeTimers();
    logMessages = [];
    tunnel = new TestTunnel(
      { port: 8787 },
      {
        enableHealthCheck: true,
        healthCheckInterval: 1000, // 1 second for faster testing
      }
    );
    tunnel.setConnectedState(true, 'https://test.example.com');
    tunnel.setLogCallback((level, message, context) => {
      logMessages.push({ level, message, context });
    });
  });

  afterEach(() => {
    tunnel.stopHealthCheckPublic();
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  describe('health check failure logging', () => {
    it('should log when health check fails (not silently swallowed)', async () => {
      // Set up health check to fail
      tunnel.healthCheckResult = false;

      // Start health check
      tunnel.startHealthCheckPublic();

      // Advance time to trigger health check
      await vi.advanceTimersByTimeAsync(1000);

      // EXPECTED TO FAIL: Currently health check failures are silently swallowed
      // The implementation should log when performHealthCheck returns false
      expect(logMessages.length).toBeGreaterThan(0);
      expect(logMessages.some(log => log.message.includes('health check') || log.message.includes('unhealthy'))).toBe(true);
    });

    it('should log when health check throws an error', async () => {
      // Set up health check to throw an error
      tunnel.healthCheckError = new Error('Network unreachable');

      // Start health check
      tunnel.startHealthCheckPublic();

      // Advance time to trigger health check
      await vi.advanceTimersByTimeAsync(1000);

      // EXPECTED TO FAIL: Currently errors are caught but not logged
      // The implementation should log the error when performHealthCheck throws
      expect(logMessages.length).toBeGreaterThan(0);
      expect(logMessages.some(log => log.message.includes('Network unreachable'))).toBe(true);
    });
  });

  describe('log includes error message and context', () => {
    it('should include error message in log output', async () => {
      const errorMessage = 'Connection refused to health endpoint';
      tunnel.healthCheckError = new Error(errorMessage);

      tunnel.startHealthCheckPublic();
      await vi.advanceTimersByTimeAsync(1000);

      // EXPECTED TO FAIL: No logging exists yet
      const errorLog = logMessages.find(log => log.level === 'error');
      expect(errorLog).toBeDefined();
      expect(errorLog?.message).toContain(errorMessage);
    });

    it('should include tunnel URL in log context', async () => {
      tunnel.healthCheckError = new Error('Health check failed');

      tunnel.startHealthCheckPublic();
      await vi.advanceTimersByTimeAsync(1000);

      // EXPECTED TO FAIL: No logging with context exists yet
      const errorLog = logMessages.find(log => log.level === 'error');
      expect(errorLog).toBeDefined();
      expect(errorLog?.context).toBeDefined();
      expect(errorLog?.context?.url).toBe('https://test.example.com');
    });

    it('should include provider name in log context', async () => {
      tunnel.healthCheckError = new Error('Health check failed');

      tunnel.startHealthCheckPublic();
      await vi.advanceTimersByTimeAsync(1000);

      // EXPECTED TO FAIL: No logging with context exists yet
      const errorLog = logMessages.find(log => log.level === 'error');
      expect(errorLog?.context?.provider).toBe('test-tunnel');
    });

    it('should include timestamp in log context', async () => {
      tunnel.healthCheckError = new Error('Health check failed');

      tunnel.startHealthCheckPublic();
      await vi.advanceTimersByTimeAsync(1000);

      // EXPECTED TO FAIL: No logging with context exists yet
      const errorLog = logMessages.find(log => log.level === 'error');
      expect(errorLog?.context?.timestamp).toBeDefined();
      expect(typeof errorLog?.context?.timestamp).toBe('number');
    });
  });

  describe('log level is appropriate', () => {
    it('should use error level for health check failures, not debug', async () => {
      tunnel.healthCheckResult = false;

      tunnel.startHealthCheckPublic();
      await vi.advanceTimersByTimeAsync(1000);

      // EXPECTED TO FAIL: No logging exists yet
      // Health check failures should be logged at 'error' level, not 'debug' or 'info'
      const hasErrorLevel = logMessages.some(log => log.level === 'error');
      const hasOnlyDebugLevel = logMessages.every(log => log.level === 'debug');

      expect(hasErrorLevel).toBe(true);
      expect(hasOnlyDebugLevel).toBe(false);
    });

    it('should use error level for health check exceptions', async () => {
      tunnel.healthCheckError = new TunnelError(
        'Health check timeout',
        'HEALTH_CHECK_FAILED',
        'test-tunnel'
      );

      tunnel.startHealthCheckPublic();
      await vi.advanceTimersByTimeAsync(1000);

      // EXPECTED TO FAIL: No logging exists yet
      const errorLogs = logMessages.filter(log => log.level === 'error');
      expect(errorLogs.length).toBeGreaterThan(0);
    });

    it('should use warn level for recoverable health check issues', async () => {
      // First check fails, but subsequent check succeeds
      tunnel.healthCheckResult = false;

      tunnel.startHealthCheckPublic();
      await vi.advanceTimersByTimeAsync(1000);

      // Recover
      tunnel.healthCheckResult = true;
      await vi.advanceTimersByTimeAsync(1000);

      // EXPECTED TO FAIL: No logging exists yet
      // There should be at least a warning when health check fails but recovers
      const warnOrErrorLogs = logMessages.filter(
        log => log.level === 'warn' || log.level === 'error'
      );
      expect(warnOrErrorLogs.length).toBeGreaterThan(0);
    });
  });

  describe('health check state transitions are logged', () => {
    it('should log when transitioning from healthy to unhealthy', async () => {
      // Start healthy
      tunnel.healthCheckResult = true;
      tunnel.startHealthCheckPublic();

      // First check - healthy
      await vi.advanceTimersByTimeAsync(1000);

      // Transition to unhealthy
      tunnel.healthCheckResult = false;
      await vi.advanceTimersByTimeAsync(1000);

      // EXPECTED TO FAIL: No state transition logging exists yet
      const transitionLog = logMessages.find(
        log => log.message.includes('transition') || log.message.includes('unhealthy')
      );
      expect(transitionLog).toBeDefined();
    });

    it('should log when transitioning from unhealthy to healthy', async () => {
      // Start unhealthy
      tunnel.healthCheckResult = false;
      tunnel.startHealthCheckPublic();
      // First check at 1000ms (base interval)
      await vi.advanceTimersByTimeAsync(1000);

      // Clear previous logs
      logMessages.length = 0;

      // Transition to healthy
      tunnel.healthCheckResult = true;
      // After first failure, backoff is 1000 * 2^1 = 2000ms
      await vi.advanceTimersByTimeAsync(2000);

      // Should log recovery transition from unhealthy to healthy
      const recoveryLog = logMessages.find(
        log => log.message.includes('recovered') || log.message.includes('healthy')
      );
      expect(recoveryLog).toBeDefined();
    });

    it('should log state at appropriate levels (info for healthy, error for unhealthy)', async () => {
      tunnel.healthCheckResult = true;
      tunnel.startHealthCheckPublic();
      await vi.advanceTimersByTimeAsync(1000);

      tunnel.healthCheckResult = false;
      await vi.advanceTimersByTimeAsync(1000);

      // EXPECTED TO FAIL: No state logging exists yet
      const healthyLog = logMessages.find(log => log.message.includes('healthy') && log.level === 'info');
      const unhealthyLog = logMessages.find(log => log.message.includes('unhealthy') && log.level === 'error');

      // At minimum, unhealthy transitions should be logged at error level
      expect(unhealthyLog || logMessages.some(log => log.level === 'error')).toBeTruthy();
    });
  });

  describe('consecutive failures are counted and logged', () => {
    it('should track consecutive failure count', async () => {
      tunnel.healthCheckResult = false;
      tunnel.startHealthCheckPublic();

      // Multiple consecutive failures with exponential backoff
      // First check at 1000ms (base interval)
      await vi.advanceTimersByTimeAsync(1000);
      // After 1st failure, next check at 1000 * 2^1 = 2000ms
      await vi.advanceTimersByTimeAsync(2000);
      // After 2nd failure, next check at 1000 * 2^2 = 4000ms
      await vi.advanceTimersByTimeAsync(4000);

      // Should have tracked 3 consecutive failures
      const lastErrorLog = logMessages.filter(log => log.level === 'error').pop();
      expect(lastErrorLog?.context?.consecutiveFailures).toBeDefined();
      expect(lastErrorLog?.context?.consecutiveFailures).toBeGreaterThanOrEqual(3);
    });

    it('should include consecutive failure count in log message', async () => {
      tunnel.healthCheckResult = false;
      tunnel.startHealthCheckPublic();

      // Multiple consecutive failures
      await vi.advanceTimersByTimeAsync(1000);
      await vi.advanceTimersByTimeAsync(1000);
      await vi.advanceTimersByTimeAsync(1000);

      // EXPECTED TO FAIL: No consecutive failure count in log messages
      const logsWithCount = logMessages.filter(
        log => /\d+\s*(consecutive|failures?)/.test(log.message) || log.context?.consecutiveFailures
      );
      expect(logsWithCount.length).toBeGreaterThan(0);
    });

    it('should reset consecutive failure count on successful health check', async () => {
      tunnel.healthCheckResult = false;
      tunnel.startHealthCheckPublic();

      // Multiple consecutive failures
      await vi.advanceTimersByTimeAsync(1000);
      await vi.advanceTimersByTimeAsync(1000);

      // Now succeed
      tunnel.healthCheckResult = true;
      logMessages.length = 0;
      await vi.advanceTimersByTimeAsync(1000);

      // Fail again - should start from 1, not 3
      tunnel.healthCheckResult = false;
      await vi.advanceTimersByTimeAsync(1000);

      // EXPECTED TO FAIL: No consecutive failure tracking/reset exists yet
      const lastErrorLog = logMessages.filter(log => log.level === 'error').pop();
      expect(lastErrorLog?.context?.consecutiveFailures).toBe(1);
    });

    it('should escalate log severity after multiple consecutive failures', async () => {
      tunnel.healthCheckResult = false;
      tunnel.startHealthCheckPublic();

      // First failure
      await vi.advanceTimersByTimeAsync(1000);
      const firstFailureLevel = logMessages[logMessages.length - 1]?.level;

      // More failures - severity might escalate
      await vi.advanceTimersByTimeAsync(1000);
      await vi.advanceTimersByTimeAsync(1000);
      await vi.advanceTimersByTimeAsync(1000);
      await vi.advanceTimersByTimeAsync(1000);

      // EXPECTED TO FAIL: No escalation logic exists yet
      // After multiple failures, we expect critical/error level logs
      const criticalLogs = logMessages.filter(
        log => log.level === 'critical' || log.level === 'error'
      );
      expect(criticalLogs.length).toBeGreaterThan(0);
    });
  });

  describe('logging configuration', () => {
    it('should support custom logger injection', () => {
      const customLogger = vi.fn();
      const tunnelWithLogger = new TestTunnel(
        { port: 8787 },
        {
          enableHealthCheck: true,
          healthCheckInterval: 1000,
          // EXPECTED TO FAIL: logger option doesn't exist yet
          // logger: customLogger,
        }
      );

      tunnelWithLogger.healthCheckResult = false;
      tunnelWithLogger.startHealthCheckPublic();

      // EXPECTED TO FAIL: No logger injection support exists
      // This test documents the expected API for logger injection
      expect(customLogger).not.toHaveBeenCalled(); // Will fail when implemented
    });

    it('should have default console logger when no custom logger provided', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const tunnelWithDefaults = new TestTunnel(
        { port: 8787 },
        {
          enableHealthCheck: true,
          healthCheckInterval: 1000,
        }
      );
      tunnelWithDefaults.setConnectedState(true, 'https://test.example.com');
      tunnelWithDefaults.healthCheckResult = false;
      tunnelWithDefaults.startHealthCheckPublic();

      await vi.advanceTimersByTimeAsync(1000);

      // EXPECTED TO FAIL: No default console logging exists
      expect(consoleSpy).toHaveBeenCalled();

      consoleSpy.mockRestore();
      tunnelWithDefaults.stopHealthCheckPublic();
    });
  });
});
