/**
 * Tests for health check exponential backoff
 *
 * These tests verify that health checks use exponential backoff when failing.
 * When a health check fails, subsequent checks should be delayed with increasing
 * intervals (e.g., 1s, 2s, 4s, 8s) to reduce load on failing services.
 *
 * RED PHASE: These tests should FAIL initially because exponential backoff
 * is not yet implemented - the current implementation uses a fixed interval.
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
  public healthCheckCallTimes: number[] = [];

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
    // Record when this health check was called
    this.healthCheckCallTimes.push(Date.now());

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

  // Set connected state for testing
  public setConnectedState(connected: boolean, url: string): void {
    this.isConnected = connected;
    this.tunnelUrl = url;
    this.process = {} as any;
  }

  // Clear recorded health check times
  public clearHealthCheckTimes(): void {
    this.healthCheckCallTimes = [];
  }

  // Get intervals between health check calls
  public getHealthCheckIntervals(): number[] {
    const intervals: number[] = [];
    for (let i = 1; i < this.healthCheckCallTimes.length; i++) {
      intervals.push(this.healthCheckCallTimes[i] - this.healthCheckCallTimes[i - 1]);
    }
    return intervals;
  }
}

describe('Health Check Exponential Backoff', () => {
  let tunnel: TestTunnel;
  const BASE_INTERVAL = 1000; // 1 second base interval for testing

  beforeEach(() => {
    vi.useFakeTimers();
    tunnel = new TestTunnel(
      { port: 8787 },
      {
        enableHealthCheck: true,
        healthCheckInterval: BASE_INTERVAL,
      }
    );
    tunnel.setConnectedState(true, 'https://test.example.com');
  });

  afterEach(() => {
    tunnel.stopHealthCheckPublic();
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  describe('backoff on failures', () => {
    it('should increase delay between health checks after failures', async () => {
      // Set up health check to always fail
      tunnel.healthCheckResult = false;
      tunnel.clearHealthCheckTimes();

      // Start health check
      tunnel.startHealthCheckPublic();

      // Advance time through multiple health check cycles
      // With exponential backoff, we expect intervals to increase:
      // 1st check at 1s, 2nd at 1s+2s=3s, 3rd at 3s+4s=7s, etc.

      // First health check after initial interval
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL);
      expect(tunnel.healthCheckCallTimes.length).toBe(1);

      // With exponential backoff, next check should be at 2x interval (2s)
      // So at 2s from first check, we should have second check
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL * 2);
      expect(tunnel.healthCheckCallTimes.length).toBe(2);

      // With exponential backoff, next check should be at 4x interval (4s)
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL * 4);
      expect(tunnel.healthCheckCallTimes.length).toBe(3);

      // EXPECTED TO FAIL: Current implementation uses fixed interval (setInterval)
      // So all intervals will be BASE_INTERVAL instead of increasing
      const intervals = tunnel.getHealthCheckIntervals();
      expect(intervals.length).toBeGreaterThanOrEqual(2);

      // Verify intervals are increasing (exponential backoff)
      // First interval should be ~2s (2x base), second ~4s (4x base)
      expect(intervals[0]).toBeGreaterThanOrEqual(BASE_INTERVAL * 1.5);
      expect(intervals[1]).toBeGreaterThan(intervals[0]);
    });

    it('should use exponential backoff formula: baseInterval * 2^failureCount', async () => {
      tunnel.healthCheckResult = false;
      tunnel.clearHealthCheckTimes();
      tunnel.startHealthCheckPublic();

      // Collect multiple failure intervals
      // First check at BASE_INTERVAL
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL);

      // Second check should be at BASE_INTERVAL * 2 (after 1 failure)
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL * 2);

      // Third check should be at BASE_INTERVAL * 4 (after 2 failures)
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL * 4);

      // Fourth check should be at BASE_INTERVAL * 8 (after 3 failures)
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL * 8);

      const intervals = tunnel.getHealthCheckIntervals();

      // EXPECTED TO FAIL: Without exponential backoff, all intervals are BASE_INTERVAL
      // With exponential backoff, they should be approximately:
      // [2000, 4000, 8000] (2s, 4s, 8s)
      expect(intervals[0]).toBeCloseTo(BASE_INTERVAL * 2, -2); // 2s with 100ms tolerance
      expect(intervals[1]).toBeCloseTo(BASE_INTERVAL * 4, -2); // 4s with 100ms tolerance
      expect(intervals[2]).toBeCloseTo(BASE_INTERVAL * 8, -2); // 8s with 100ms tolerance
    });

    it('should cap maximum backoff delay', async () => {
      tunnel.healthCheckResult = false;
      tunnel.clearHealthCheckTimes();
      tunnel.startHealthCheckPublic();

      // Simulate many consecutive failures
      // Without a cap, 10 failures would result in 2^10 * BASE_INTERVAL = 1024s delay
      // A reasonable max cap would be something like 60s or 120s

      const MAX_BACKOFF = 60000; // Expected max backoff: 60 seconds

      // Run through enough failures to potentially exceed max
      for (let i = 0; i < 10; i++) {
        await vi.advanceTimersByTimeAsync(Math.min(BASE_INTERVAL * Math.pow(2, i), MAX_BACKOFF));
      }

      const intervals = tunnel.getHealthCheckIntervals();
      const maxInterval = Math.max(...intervals);

      // EXPECTED TO FAIL: No max cap is implemented
      // All intervals should be capped at MAX_BACKOFF
      expect(maxInterval).toBeLessThanOrEqual(MAX_BACKOFF);
    });
  });

  describe('backoff reset on success', () => {
    it('should reset backoff to base interval after successful health check', async () => {
      tunnel.healthCheckResult = false;
      tunnel.clearHealthCheckTimes();
      tunnel.startHealthCheckPublic();

      // First check fails
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL);
      expect(tunnel.healthCheckCallTimes.length).toBe(1);

      // Second check with backoff (2s)
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL * 2);
      expect(tunnel.healthCheckCallTimes.length).toBe(2);

      // Now succeed
      tunnel.healthCheckResult = true;

      // Third check with backoff (4s) - but this one succeeds
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL * 4);
      expect(tunnel.healthCheckCallTimes.length).toBe(3);

      // Record time after success
      const timeAfterSuccess = tunnel.healthCheckCallTimes[2];
      tunnel.clearHealthCheckTimes();
      tunnel.healthCheckCallTimes.push(timeAfterSuccess);

      // Next check should be back to BASE_INTERVAL (backoff reset)
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL);

      // EXPECTED TO FAIL: Backoff is not implemented, so no reset behavior exists
      expect(tunnel.healthCheckCallTimes.length).toBe(2);
      const intervalAfterReset = tunnel.healthCheckCallTimes[1] - tunnel.healthCheckCallTimes[0];
      expect(intervalAfterReset).toBeCloseTo(BASE_INTERVAL, -2);
    });

    it('should not use backoff when health checks are succeeding', async () => {
      tunnel.healthCheckResult = true;
      tunnel.clearHealthCheckTimes();
      tunnel.startHealthCheckPublic();

      // Run multiple successful health checks
      for (let i = 0; i < 5; i++) {
        await vi.advanceTimersByTimeAsync(BASE_INTERVAL);
      }

      const intervals = tunnel.getHealthCheckIntervals();

      // All intervals should be close to BASE_INTERVAL when succeeding
      for (const interval of intervals) {
        expect(interval).toBeCloseTo(BASE_INTERVAL, -2);
      }
    });
  });

  describe('backoff with exceptions', () => {
    it('should apply exponential backoff when health check throws errors', async () => {
      tunnel.healthCheckError = new Error('Connection refused');
      tunnel.clearHealthCheckTimes();
      tunnel.startHealthCheckPublic();

      // First check (throws error)
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL);
      expect(tunnel.healthCheckCallTimes.length).toBe(1);

      // Second check with backoff (2s)
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL * 2);
      expect(tunnel.healthCheckCallTimes.length).toBe(2);

      // Third check with backoff (4s)
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL * 4);
      expect(tunnel.healthCheckCallTimes.length).toBe(3);

      const intervals = tunnel.getHealthCheckIntervals();

      // EXPECTED TO FAIL: No exponential backoff on exceptions
      expect(intervals[0]).toBeGreaterThanOrEqual(BASE_INTERVAL * 1.5);
      expect(intervals[1]).toBeGreaterThan(intervals[0]);
    });

    it('should apply backoff when health check returns false OR throws', async () => {
      tunnel.clearHealthCheckTimes();
      tunnel.startHealthCheckPublic();

      // First check - return false
      tunnel.healthCheckResult = false;
      tunnel.healthCheckError = null;
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL);

      // Second check - throw error (should still increase backoff)
      tunnel.healthCheckResult = true;
      tunnel.healthCheckError = new Error('Network error');
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL * 2);

      // Third check - return false again (should continue backoff)
      tunnel.healthCheckResult = false;
      tunnel.healthCheckError = null;
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL * 4);

      const intervals = tunnel.getHealthCheckIntervals();

      // EXPECTED TO FAIL: Both failure modes should contribute to backoff
      expect(intervals[0]).toBeCloseTo(BASE_INTERVAL * 2, -2);
      expect(intervals[1]).toBeCloseTo(BASE_INTERVAL * 4, -2);
    });
  });

  describe('backoff configuration', () => {
    it('should support configurable backoff multiplier', async () => {
      const MULTIPLIER = 3; // Triple the delay each time instead of double

      const tunnelWithMultiplier = new TestTunnel(
        { port: 8787 },
        {
          enableHealthCheck: true,
          healthCheckInterval: BASE_INTERVAL,
          backoffMultiplier: MULTIPLIER,
          enableJitter: false,
        }
      );
      tunnelWithMultiplier.setConnectedState(true, 'https://test.example.com');
      tunnelWithMultiplier.healthCheckResult = false;

      tunnelWithMultiplier.startHealthCheckPublic();

      await vi.advanceTimersByTimeAsync(BASE_INTERVAL);
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL * MULTIPLIER);
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL * MULTIPLIER * MULTIPLIER);

      const intervals = tunnelWithMultiplier.getHealthCheckIntervals();

      // EXPECTED TO FAIL: No configurable multiplier exists
      expect(intervals[0]).toBeCloseTo(BASE_INTERVAL * MULTIPLIER, -2);
      expect(intervals[1]).toBeCloseTo(BASE_INTERVAL * MULTIPLIER * MULTIPLIER, -2);

      tunnelWithMultiplier.stopHealthCheckPublic();
    });

    it('should support configurable maximum backoff', async () => {
      const MAX_BACKOFF = 5000; // 5 second max

      const tunnelWithMaxBackoff = new TestTunnel(
        { port: 8787 },
        {
          enableHealthCheck: true,
          healthCheckInterval: BASE_INTERVAL,
          maxBackoff: MAX_BACKOFF,
          enableJitter: false,
        }
      );
      tunnelWithMaxBackoff.setConnectedState(true, 'https://test.example.com');
      tunnelWithMaxBackoff.healthCheckResult = false;

      tunnelWithMaxBackoff.startHealthCheckPublic();

      // Run enough failures to exceed max
      for (let i = 0; i < 5; i++) {
        await vi.advanceTimersByTimeAsync(Math.min(BASE_INTERVAL * Math.pow(2, i), MAX_BACKOFF));
      }

      const intervals = tunnelWithMaxBackoff.getHealthCheckIntervals();
      const maxInterval = Math.max(...intervals);

      // EXPECTED TO FAIL: No max backoff configuration exists
      expect(maxInterval).toBeLessThanOrEqual(MAX_BACKOFF);

      tunnelWithMaxBackoff.stopHealthCheckPublic();
    });
  });

  describe('jitter', () => {
    it('should add random jitter to backoff delays to prevent thundering herd', async () => {
      // Create tunnel with jitter enabled
      const jitterTunnel = new TestTunnel(
        { port: 8787 },
        {
          enableHealthCheck: true,
          healthCheckInterval: BASE_INTERVAL,
          enableJitter: true,
        }
      );
      jitterTunnel.setConnectedState(true, 'https://test.example.com');
      jitterTunnel.healthCheckResult = false;

      // Mock Math.random to return different values on each call
      let randomCallCount = 0;
      const randomValues = [0.1, 0.9, 0.3, 0.7, 0.2, 0.8, 0.4, 0.6, 0.5];
      const originalRandom = Math.random;
      vi.spyOn(Math, 'random').mockImplementation(() => {
        const value = randomValues[randomCallCount % randomValues.length];
        randomCallCount++;
        return value;
      });

      // Run multiple test runs to check for jitter
      const allIntervals: number[][] = [];

      for (let run = 0; run < 3; run++) {
        jitterTunnel.clearHealthCheckTimes();
        jitterTunnel.stopHealthCheckPublic();
        jitterTunnel.startHealthCheckPublic();

        await vi.advanceTimersByTimeAsync(BASE_INTERVAL);
        await vi.advanceTimersByTimeAsync(BASE_INTERVAL * 2.1); // Slightly more to account for jitter
        await vi.advanceTimersByTimeAsync(BASE_INTERVAL * 4.1);

        allIntervals.push(jitterTunnel.getHealthCheckIntervals());
      }

      jitterTunnel.stopHealthCheckPublic();

      // Restore Math.random
      vi.mocked(Math.random).mockRestore();

      // With jitter, intervals should vary between runs
      const firstRunIntervals = allIntervals[0];
      const secondRunIntervals = allIntervals[1];

      // At least one interval should differ due to jitter
      // (or verify intervals are not exact multiples of BASE_INTERVAL)
      const hasJitter = firstRunIntervals.some(
        (interval, i) => Math.abs(interval - secondRunIntervals[i]) > 5
      );
      expect(hasJitter).toBe(true);
    });
  });

  describe('integration with consecutive failure tracking', () => {
    it('should use consecutive failure count to determine backoff delay', async () => {
      tunnel.healthCheckResult = false;
      tunnel.clearHealthCheckTimes();
      tunnel.startHealthCheckPublic();

      // After N consecutive failures, delay should be baseInterval * 2^N
      // (capped at max backoff)

      // 1st failure: delay = 1s * 2^1 = 2s
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL);

      // 2nd failure: delay = 1s * 2^2 = 4s
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL * 2);

      // 3rd failure: delay = 1s * 2^3 = 8s
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL * 4);

      // Reset by succeeding
      tunnel.healthCheckResult = true;
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL * 8);

      // Now fail again - should start from 2s again
      tunnel.healthCheckResult = false;
      tunnel.clearHealthCheckTimes();

      await vi.advanceTimersByTimeAsync(BASE_INTERVAL);
      await vi.advanceTimersByTimeAsync(BASE_INTERVAL * 2);

      const intervalsAfterReset = tunnel.getHealthCheckIntervals();

      // EXPECTED TO FAIL: No backoff is implemented
      // First interval after reset should be ~2s (2x base), not continuing from 8s
      expect(intervalsAfterReset[0]).toBeCloseTo(BASE_INTERVAL * 2, -2);
    });
  });
});
