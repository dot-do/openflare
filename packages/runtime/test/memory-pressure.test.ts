/**
 * RED Phase Tests: Memory Pressure Monitoring
 *
 * These tests verify memory pressure monitoring and eviction policies for DO instances.
 * They are written BEFORE implementation (RED phase of TDD) and will FAIL until:
 * 1. MemoryMonitor class is implemented
 * 2. Memory tracking is integrated into OpenFlareRuntime
 * 3. Eviction policies are implemented
 *
 * Architecture Context:
 * - In-memory state can grow unbounded without monitoring
 * - Need configurable thresholds for warning and eviction
 * - LRU eviction policy ensures inactive DOs are removed first
 * - Memory metrics enable observability and capacity planning
 * - Graceful degradation prevents OOM crashes
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
// @ts-expect-error - MemoryMonitor not yet implemented
import { MemoryMonitor } from '../src/memory-monitor.js';
import {
  OpenFlareRuntime,
  type RuntimeConfig,
  type ManagedDOInstance,
} from '../src/index.js';

// ============================================================================
// Test Helpers
// ============================================================================

function createTestConfig(overrides: Partial<RuntimeConfig> = {}): RuntimeConfig {
  return {
    instanceId: 'test-memory-monitor',
    iceberg: {
      endpoint: 'https://s3.test.com',
      bucket: 'test-bucket',
      accessKeyId: 'test-key',
      secretAccessKey: 'test-secret',
      basePath: 'test',
    },
    ...overrides,
  };
}

/**
 * Simulate memory allocation by creating large objects
 */
function allocateMemory(sizeInMB: number): Uint8Array {
  return new Uint8Array(sizeInMB * 1024 * 1024);
}

// ============================================================================
// MemoryMonitor Class Tests
// ============================================================================

describe('MemoryMonitor', () => {
  describe('initialization', () => {
    it('should create MemoryMonitor with default thresholds', () => {
      // @ts-expect-error - MemoryMonitor not yet implemented
      const monitor = new MemoryMonitor();

      expect(monitor).toBeDefined();
      expect(monitor.warningThreshold).toBe(0.8); // 80% default
      expect(monitor.criticalThreshold).toBe(0.95); // 95% default
    });

    it('should create MemoryMonitor with custom thresholds', () => {
      // @ts-expect-error - MemoryMonitor not yet implemented
      const monitor = new MemoryMonitor({
        warningThreshold: 0.7,
        criticalThreshold: 0.9,
      });

      expect(monitor.warningThreshold).toBe(0.7);
      expect(monitor.criticalThreshold).toBe(0.9);
    });

    it('should validate threshold ranges (0-1)', () => {
      // @ts-expect-error - MemoryMonitor not yet implemented
      expect(() => new MemoryMonitor({ warningThreshold: 1.5 })).toThrow(
        'warningThreshold must be between 0 and 1'
      );

      // @ts-expect-error - MemoryMonitor not yet implemented
      expect(() => new MemoryMonitor({ criticalThreshold: -0.1 })).toThrow(
        'criticalThreshold must be between 0 and 1'
      );
    });

    it('should validate warning < critical threshold', () => {
      // @ts-expect-error - MemoryMonitor not yet implemented
      expect(() => new MemoryMonitor({
        warningThreshold: 0.9,
        criticalThreshold: 0.8,
      })).toThrow('warningThreshold must be less than criticalThreshold');
    });
  });

  describe('memory tracking', () => {
    let monitor: any;

    beforeEach(() => {
      // @ts-expect-error - MemoryMonitor not yet implemented
      monitor = new MemoryMonitor({
        warningThreshold: 0.8,
        criticalThreshold: 0.95,
      });
    });

    it('should track total memory usage', () => {
      expect(monitor.totalMemoryUsed).toBe(0);

      // Track a DO instance
      monitor.trackInstance('do-1', 1024 * 1024); // 1 MB
      expect(monitor.totalMemoryUsed).toBe(1024 * 1024);

      // Track another instance
      monitor.trackInstance('do-2', 2 * 1024 * 1024); // 2 MB
      expect(monitor.totalMemoryUsed).toBe(3 * 1024 * 1024);
    });

    it('should track memory per DO instance', () => {
      monitor.trackInstance('do-1', 1024 * 1024);
      monitor.trackInstance('do-2', 2 * 1024 * 1024);

      expect(monitor.getInstanceMemory('do-1')).toBe(1024 * 1024);
      expect(monitor.getInstanceMemory('do-2')).toBe(2 * 1024 * 1024);
      expect(monitor.getInstanceMemory('do-3')).toBeUndefined();
    });

    it('should update memory usage when instance changes', () => {
      monitor.trackInstance('do-1', 1024 * 1024);
      expect(monitor.totalMemoryUsed).toBe(1024 * 1024);

      // Simulate growth
      monitor.trackInstance('do-1', 2 * 1024 * 1024);
      expect(monitor.totalMemoryUsed).toBe(2 * 1024 * 1024);
      expect(monitor.getInstanceMemory('do-1')).toBe(2 * 1024 * 1024);
    });

    it('should untrack instance when removed', () => {
      monitor.trackInstance('do-1', 1024 * 1024);
      monitor.trackInstance('do-2', 2 * 1024 * 1024);
      expect(monitor.totalMemoryUsed).toBe(3 * 1024 * 1024);

      monitor.untrackInstance('do-1');
      expect(monitor.totalMemoryUsed).toBe(2 * 1024 * 1024);
      expect(monitor.getInstanceMemory('do-1')).toBeUndefined();
    });

    it('should return list of tracked instances', () => {
      monitor.trackInstance('do-1', 1024 * 1024);
      monitor.trackInstance('do-2', 2 * 1024 * 1024);
      monitor.trackInstance('do-3', 512 * 1024);

      const instances = monitor.getTrackedInstances();
      expect(instances).toHaveLength(3);
      expect(instances.map((i: any) => i.id)).toEqual(['do-1', 'do-2', 'do-3']);
    });
  });

  describe('memory pressure detection', () => {
    let monitor: any;

    beforeEach(() => {
      // @ts-expect-error - MemoryMonitor not yet implemented
      monitor = new MemoryMonitor({
        warningThreshold: 0.8,
        criticalThreshold: 0.95,
        maxMemoryBytes: 100 * 1024 * 1024, // 100 MB limit
      });
    });

    it('should detect normal memory state', () => {
      monitor.trackInstance('do-1', 50 * 1024 * 1024); // 50 MB / 100 MB = 50%
      expect(monitor.getMemoryPressure()).toBe('normal');
    });

    it('should detect warning memory state', () => {
      monitor.trackInstance('do-1', 85 * 1024 * 1024); // 85 MB / 100 MB = 85%
      expect(monitor.getMemoryPressure()).toBe('warning');
    });

    it('should detect critical memory state', () => {
      monitor.trackInstance('do-1', 96 * 1024 * 1024); // 96 MB / 100 MB = 96%
      expect(monitor.getMemoryPressure()).toBe('critical');
    });

    it('should calculate memory usage percentage', () => {
      monitor.trackInstance('do-1', 75 * 1024 * 1024);
      expect(monitor.getMemoryUsagePercent()).toBe(0.75);
    });

    it('should emit warning event at threshold', () => {
      const warningHandler = vi.fn();
      monitor.on('warning', warningHandler);

      // Below threshold
      monitor.trackInstance('do-1', 70 * 1024 * 1024);
      expect(warningHandler).not.toHaveBeenCalled();

      // Cross threshold
      monitor.trackInstance('do-2', 15 * 1024 * 1024);
      expect(warningHandler).toHaveBeenCalledWith({
        pressure: 'warning',
        usagePercent: 0.85,
        totalMemory: 85 * 1024 * 1024,
      });
    });

    it('should emit critical event at threshold', () => {
      const criticalHandler = vi.fn();
      monitor.on('critical', criticalHandler);

      monitor.trackInstance('do-1', 96 * 1024 * 1024);
      expect(criticalHandler).toHaveBeenCalledWith({
        pressure: 'critical',
        usagePercent: 0.96,
        totalMemory: 96 * 1024 * 1024,
      });
    });
  });

  describe('LRU eviction policy', () => {
    let monitor: any;

    beforeEach(() => {
      // @ts-expect-error - MemoryMonitor not yet implemented
      monitor = new MemoryMonitor({
        warningThreshold: 0.8,
        criticalThreshold: 0.95,
        maxMemoryBytes: 100 * 1024 * 1024,
        evictionPolicy: 'lru',
      });
    });

    it('should track last access time for instances', () => {
      const now = Date.now();
      monitor.trackInstance('do-1', 1024 * 1024);
      monitor.recordAccess('do-1');

      const accessTime = monitor.getLastAccessTime('do-1');
      expect(accessTime).toBeGreaterThanOrEqual(now);
    });

    it('should identify candidates for eviction (LRU)', () => {
      // Create instances with different access times
      monitor.trackInstance('do-1', 10 * 1024 * 1024);
      monitor.recordAccess('do-1');

      // Simulate time passing
      vi.advanceTimersByTime(1000);

      monitor.trackInstance('do-2', 10 * 1024 * 1024);
      monitor.recordAccess('do-2');

      vi.advanceTimersByTime(1000);

      monitor.trackInstance('do-3', 10 * 1024 * 1024);
      monitor.recordAccess('do-3');

      // do-1 is least recently used
      const candidates = monitor.getEvictionCandidates(1);
      expect(candidates).toHaveLength(1);
      expect(candidates[0].id).toBe('do-1');
    });

    it('should get multiple eviction candidates in LRU order', () => {
      monitor.trackInstance('do-1', 10 * 1024 * 1024);
      monitor.recordAccess('do-1');
      vi.advanceTimersByTime(1000);

      monitor.trackInstance('do-2', 10 * 1024 * 1024);
      monitor.recordAccess('do-2');
      vi.advanceTimersByTime(1000);

      monitor.trackInstance('do-3', 10 * 1024 * 1024);
      monitor.recordAccess('do-3');

      const candidates = monitor.getEvictionCandidates(2);
      expect(candidates).toHaveLength(2);
      expect(candidates[0].id).toBe('do-1'); // Oldest
      expect(candidates[1].id).toBe('do-2'); // Second oldest
    });

    it('should calculate memory to free for target', () => {
      monitor.trackInstance('do-1', 96 * 1024 * 1024); // 96% usage

      // Need to free memory to get back to 70%
      const bytesToFree = monitor.calculateBytesToFree(0.7);
      expect(bytesToFree).toBe(26 * 1024 * 1024); // Free 26 MB to reach 70 MB (70%)
    });

    it('should select instances to evict to reach target', () => {
      monitor.trackInstance('do-1', 10 * 1024 * 1024);
      monitor.recordAccess('do-1');
      vi.advanceTimersByTime(1000);

      monitor.trackInstance('do-2', 20 * 1024 * 1024);
      monitor.recordAccess('do-2');
      vi.advanceTimersByTime(1000);

      monitor.trackInstance('do-3', 30 * 1024 * 1024);
      monitor.recordAccess('do-3');
      vi.advanceTimersByTime(1000);

      monitor.trackInstance('do-4', 30 * 1024 * 1024);
      monitor.recordAccess('do-4');
      // Total: 90 MB

      // Need to free 30 MB to reach 60% (60 MB)
      const toEvict = monitor.selectInstancesForEviction(30 * 1024 * 1024);

      // Should select do-1 (10 MB) + do-2 (20 MB) = 30 MB
      expect(toEvict).toHaveLength(2);
      expect(toEvict.map((i: any) => i.id)).toEqual(['do-1', 'do-2']);
    });
  });

  describe('memory metrics', () => {
    let monitor: any;

    beforeEach(() => {
      // @ts-expect-error - MemoryMonitor not yet implemented
      monitor = new MemoryMonitor({
        maxMemoryBytes: 100 * 1024 * 1024,
      });
    });

    it('should expose memory metrics', () => {
      monitor.trackInstance('do-1', 30 * 1024 * 1024);
      monitor.trackInstance('do-2', 20 * 1024 * 1024);

      const metrics = monitor.getMetrics();

      expect(metrics).toMatchObject({
        totalMemoryUsed: 50 * 1024 * 1024,
        maxMemoryBytes: 100 * 1024 * 1024,
        usagePercent: 0.5,
        pressure: 'normal',
        instanceCount: 2,
        largestInstance: {
          id: 'do-1',
          memoryBytes: 30 * 1024 * 1024,
        },
      });
    });

    it('should track memory high water mark', () => {
      monitor.trackInstance('do-1', 50 * 1024 * 1024);
      const metrics1 = monitor.getMetrics();
      expect(metrics1.highWaterMark).toBe(50 * 1024 * 1024);

      monitor.trackInstance('do-2', 30 * 1024 * 1024);
      const metrics2 = monitor.getMetrics();
      expect(metrics2.highWaterMark).toBe(80 * 1024 * 1024);

      monitor.untrackInstance('do-1');
      const metrics3 = monitor.getMetrics();
      expect(metrics3.highWaterMark).toBe(80 * 1024 * 1024); // Stays at peak
    });

    it('should provide instance size distribution', () => {
      monitor.trackInstance('do-1', 1 * 1024 * 1024);
      monitor.trackInstance('do-2', 5 * 1024 * 1024);
      monitor.trackInstance('do-3', 10 * 1024 * 1024);
      monitor.trackInstance('do-4', 20 * 1024 * 1024);
      monitor.trackInstance('do-5', 30 * 1024 * 1024);

      const distribution = monitor.getSizeDistribution();

      expect(distribution).toMatchObject({
        min: 1 * 1024 * 1024,
        max: 30 * 1024 * 1024,
        mean: 13.2 * 1024 * 1024,
        median: 10 * 1024 * 1024,
        p95: 30 * 1024 * 1024,
      });
    });
  });
});

// ============================================================================
// OpenFlareRuntime Integration Tests
// ============================================================================

describe('OpenFlareRuntime - Memory Monitoring Integration', () => {
  let runtime: OpenFlareRuntime;

  beforeEach(() => {
    OpenFlareRuntime._clearGlobalState();
  });

  afterEach(async () => {
    if (runtime) {
      await runtime.shutdown({ persist: false });
    }
  });

  describe('configuration', () => {
    it('should create runtime with memory monitoring enabled', async () => {
      runtime = new OpenFlareRuntime(createTestConfig({
        // @ts-expect-error - memory config not yet implemented
        memory: {
          enabled: true,
          warningThreshold: 0.8,
          criticalThreshold: 0.95,
          maxMemoryBytes: 100 * 1024 * 1024,
        },
      }));

      await runtime.initialize();

      // @ts-expect-error - memoryMonitor not yet implemented
      expect(runtime.memoryMonitor).toBeDefined();
      // @ts-expect-error - memoryMonitor not yet implemented
      expect(runtime.memoryMonitor.warningThreshold).toBe(0.8);
    });

    it('should create runtime with memory monitoring disabled', async () => {
      runtime = new OpenFlareRuntime(createTestConfig({
        // @ts-expect-error - memory config not yet implemented
        memory: {
          enabled: false,
        },
      }));

      await runtime.initialize();

      // @ts-expect-error - memoryMonitor not yet implemented
      expect(runtime.memoryMonitor).toBeNull();
    });

    it('should use default memory config if not specified', async () => {
      runtime = new OpenFlareRuntime(createTestConfig());
      await runtime.initialize();

      // @ts-expect-error - memoryMonitor not yet implemented
      expect(runtime.memoryMonitor).toBeDefined();
      // @ts-expect-error - memoryMonitor not yet implemented
      expect(runtime.memoryMonitor.warningThreshold).toBe(0.8);
    });
  });

  describe('automatic memory tracking', () => {
    beforeEach(async () => {
      runtime = new OpenFlareRuntime(createTestConfig({
        // @ts-expect-error - memory config not yet implemented
        memory: {
          enabled: true,
          maxMemoryBytes: 100 * 1024 * 1024,
        },
      }));
      await runtime.initialize();
    });

    it('should track memory when DO instance is created', async () => {
      const instance = await runtime.getOrCreate('do-1', 'TestDO');

      // @ts-expect-error - memoryMonitor not yet implemented
      const tracked = runtime.memoryMonitor.getInstanceMemory('do-1');
      expect(tracked).toBeGreaterThan(0);
    });

    it('should update memory when DO state changes', async () => {
      const instance = await runtime.getOrCreate('do-1', 'TestDO');

      // @ts-expect-error - memoryMonitor not yet implemented
      const initialMemory = runtime.memoryMonitor.getInstanceMemory('do-1');

      // Add data to storage
      await instance.state.storage.put('data', allocateMemory(5));

      // @ts-expect-error - memoryMonitor not yet implemented
      const newMemory = runtime.memoryMonitor.getInstanceMemory('do-1');
      expect(newMemory).toBeGreaterThan(initialMemory);
    });

    it('should untrack memory when DO instance is released', async () => {
      const instance = await runtime.getOrCreate('do-1', 'TestDO');

      // @ts-expect-error - memoryMonitor not yet implemented
      expect(runtime.memoryMonitor.getInstanceMemory('do-1')).toBeGreaterThan(0);

      await runtime.release('do-1');

      // @ts-expect-error - memoryMonitor not yet implemented
      expect(runtime.memoryMonitor.getInstanceMemory('do-1')).toBeUndefined();
    });

    it('should record access time when DO is accessed', async () => {
      const instance = await runtime.getOrCreate('do-1', 'TestDO');
      const accessBefore = Date.now();

      await instance.state.storage.get('key');

      // @ts-expect-error - memoryMonitor not yet implemented
      const accessTime = runtime.memoryMonitor.getLastAccessTime('do-1');
      expect(accessTime).toBeGreaterThanOrEqual(accessBefore);
    });
  });

  describe('memory pressure events', () => {
    beforeEach(async () => {
      runtime = new OpenFlareRuntime(createTestConfig({
        // @ts-expect-error - memory config not yet implemented
        memory: {
          enabled: true,
          warningThreshold: 0.8,
          criticalThreshold: 0.95,
          maxMemoryBytes: 100 * 1024 * 1024,
        },
      }));
      await runtime.initialize();
    });

    it('should emit memory:warning event at threshold', async () => {
      const warningHandler = vi.fn();
      runtime.on(warningHandler);

      // Create instances to reach warning threshold
      await runtime.getOrCreate('do-1', 'TestDO');
      // Simulate large state
      const instance = runtime.get('do-1')!;
      await instance.state.storage.put('data', allocateMemory(85));

      // Should have emitted warning event
      expect(warningHandler).toHaveBeenCalledWith('memory:warning', expect.objectContaining({
        pressure: 'warning',
        usagePercent: expect.any(Number),
      }));
    });

    it('should emit memory:critical event at threshold', async () => {
      const criticalHandler = vi.fn();
      runtime.on(criticalHandler);

      await runtime.getOrCreate('do-1', 'TestDO');
      const instance = runtime.get('do-1')!;
      await instance.state.storage.put('data', allocateMemory(96));

      expect(criticalHandler).toHaveBeenCalledWith('memory:critical', expect.objectContaining({
        pressure: 'critical',
        usagePercent: expect.any(Number),
      }));
    });
  });

  describe('automatic eviction under memory pressure', () => {
    beforeEach(async () => {
      runtime = new OpenFlareRuntime(createTestConfig({
        // @ts-expect-error - memory config not yet implemented
        memory: {
          enabled: true,
          criticalThreshold: 0.95,
          maxMemoryBytes: 100 * 1024 * 1024,
          autoEvict: true,
          evictionPolicy: 'lru',
          evictionTarget: 0.7, // Evict to 70% when critical
        },
      }));
      await runtime.initialize();
    });

    it('should automatically evict LRU instances at critical threshold', async () => {
      // Create instances
      const do1 = await runtime.getOrCreate('do-1', 'TestDO');
      await do1.state.storage.put('data', allocateMemory(30));
      vi.advanceTimersByTime(1000);

      const do2 = await runtime.getOrCreate('do-2', 'TestDO');
      await do2.state.storage.put('data', allocateMemory(30));
      vi.advanceTimersByTime(1000);

      const do3 = await runtime.getOrCreate('do-3', 'TestDO');
      await do3.state.storage.put('data', allocateMemory(30));
      // Total: 90 MB

      vi.advanceTimersByTime(1000);

      // Push to critical threshold
      const do4 = await runtime.getOrCreate('do-4', 'TestDO');
      await do4.state.storage.put('data', allocateMemory(10));
      // Total: 100 MB (100% - triggers critical)

      // Should auto-evict do-1 and do-2 (oldest) to reach 70 MB
      expect(runtime.has('do-1')).toBe(false);
      expect(runtime.has('do-2')).toBe(false);
      expect(runtime.has('do-3')).toBe(true);
      expect(runtime.has('do-4')).toBe(true);
    });

    it('should persist dirty state before eviction', async () => {
      const persistSpy = vi.spyOn(runtime, 'persist');

      const do1 = await runtime.getOrCreate('do-1', 'TestDO');
      await do1.state.storage.put('data', allocateMemory(50));
      do1.dirty = true;

      vi.advanceTimersByTime(1000);

      const do2 = await runtime.getOrCreate('do-2', 'TestDO');
      await do2.state.storage.put('data', allocateMemory(50));
      // Triggers critical, should evict do-1

      expect(persistSpy).toHaveBeenCalledWith('do-1');
    });

    it('should emit memory:evicted event for each eviction', async () => {
      const evictedHandler = vi.fn();
      runtime.on(evictedHandler);

      await runtime.getOrCreate('do-1', 'TestDO');
      const instance = runtime.get('do-1')!;
      await instance.state.storage.put('data', allocateMemory(50));

      vi.advanceTimersByTime(1000);

      await runtime.getOrCreate('do-2', 'TestDO');
      const instance2 = runtime.get('do-2')!;
      await instance2.state.storage.put('data', allocateMemory(50));
      // Should trigger eviction of do-1

      expect(evictedHandler).toHaveBeenCalledWith('memory:evicted', expect.objectContaining({
        doId: 'do-1',
        reason: 'memory_pressure',
      }));
    });

    it('should handle eviction failures gracefully', async () => {
      const errorHandler = vi.fn();
      runtime.on(errorHandler);

      // Mock persist to fail
      vi.spyOn(runtime, 'persist').mockRejectedValue(new Error('Persist failed'));

      await runtime.getOrCreate('do-1', 'TestDO');
      const instance = runtime.get('do-1')!;
      await instance.state.storage.put('data', allocateMemory(50));

      vi.advanceTimersByTime(1000);

      await runtime.getOrCreate('do-2', 'TestDO');
      const instance2 = runtime.get('do-2')!;
      await instance2.state.storage.put('data', allocateMemory(50));

      // Should emit error but continue
      expect(errorHandler).toHaveBeenCalledWith('error', expect.objectContaining({
        type: 'eviction_failed',
        doId: 'do-1',
      }));
    });
  });

  describe('manual eviction control', () => {
    beforeEach(async () => {
      runtime = new OpenFlareRuntime(createTestConfig({
        // @ts-expect-error - memory config not yet implemented
        memory: {
          enabled: true,
          maxMemoryBytes: 100 * 1024 * 1024,
          autoEvict: false, // Disable auto-eviction
        },
      }));
      await runtime.initialize();
    });

    it('should provide manual eviction method', async () => {
      await runtime.getOrCreate('do-1', 'TestDO');
      await runtime.getOrCreate('do-2', 'TestDO');

      // @ts-expect-error - evictInstances not yet implemented
      const evicted = await runtime.evictInstances(['do-1']);

      expect(evicted).toEqual(['do-1']);
      expect(runtime.has('do-1')).toBe(false);
      expect(runtime.has('do-2')).toBe(true);
    });

    it('should provide method to evict to target usage', async () => {
      await runtime.getOrCreate('do-1', 'TestDO');
      const instance1 = runtime.get('do-1')!;
      await instance1.state.storage.put('data', allocateMemory(50));

      vi.advanceTimersByTime(1000);

      await runtime.getOrCreate('do-2', 'TestDO');
      const instance2 = runtime.get('do-2')!;
      await instance2.state.storage.put('data', allocateMemory(40));
      // Total: 90 MB

      // @ts-expect-error - evictToTarget not yet implemented
      const evicted = await runtime.evictToTarget(0.5); // Target 50 MB

      expect(evicted).toContain('do-1'); // Oldest should be evicted
      // @ts-expect-error - memoryMonitor not yet implemented
      expect(runtime.memoryMonitor.getMemoryUsagePercent()).toBeLessThanOrEqual(0.5);
    });
  });

  describe('memory metrics exposure', () => {
    beforeEach(async () => {
      runtime = new OpenFlareRuntime(createTestConfig({
        // @ts-expect-error - memory config not yet implemented
        memory: {
          enabled: true,
          maxMemoryBytes: 100 * 1024 * 1024,
        },
      }));
      await runtime.initialize();
    });

    it('should expose memory metrics via runtime', async () => {
      await runtime.getOrCreate('do-1', 'TestDO');
      await runtime.getOrCreate('do-2', 'TestDO');

      // @ts-expect-error - getMemoryMetrics not yet implemented
      const metrics = runtime.getMemoryMetrics();

      expect(metrics).toMatchObject({
        totalMemoryUsed: expect.any(Number),
        maxMemoryBytes: 100 * 1024 * 1024,
        usagePercent: expect.any(Number),
        pressure: expect.stringMatching(/normal|warning|critical/),
        instanceCount: 2,
      });
    });

    it('should include memory metrics in runtime status', async () => {
      await runtime.getOrCreate('do-1', 'TestDO');

      // @ts-expect-error - getStatus not yet implemented
      const status = runtime.getStatus();

      expect(status.memory).toMatchObject({
        enabled: true,
        usagePercent: expect.any(Number),
        pressure: expect.any(String),
      });
    });
  });

  describe('graceful degradation under memory pressure', () => {
    beforeEach(async () => {
      runtime = new OpenFlareRuntime(createTestConfig({
        // @ts-expect-error - memory config not yet implemented
        memory: {
          enabled: true,
          criticalThreshold: 0.95,
          maxMemoryBytes: 100 * 1024 * 1024,
          autoEvict: true,
          // @ts-expect-error - degradation config not yet implemented
          degradation: {
            enabled: true,
            // Reduce checkpoint frequency under pressure
            checkpointScaling: true,
          },
        },
      }));
      await runtime.initialize();
    });

    it('should reduce checkpoint frequency under memory pressure', async () => {
      // @ts-expect-error - memoryMonitor not yet implemented
      const initialInterval = runtime._checkpointIntervalMs;

      // Create instances to reach warning threshold
      await runtime.getOrCreate('do-1', 'TestDO');
      const instance = runtime.get('do-1')!;
      await instance.state.storage.put('data', allocateMemory(85));

      // Checkpoint interval should increase under pressure
      // @ts-expect-error - _checkpointIntervalMs not yet implemented
      const pressureInterval = runtime._checkpointIntervalMs;
      expect(pressureInterval).toBeGreaterThan(initialInterval);
    });

    it('should reject new instances at critical threshold', async () => {
      // Fill memory to critical
      await runtime.getOrCreate('do-1', 'TestDO');
      const instance = runtime.get('do-1')!;
      await instance.state.storage.put('data', allocateMemory(96));

      // Should reject new instance creation
      await expect(
        runtime.getOrCreate('do-2', 'TestDO')
      ).rejects.toThrow('Memory pressure critical: cannot create new instances');
    });

    it('should allow existing instances to continue at critical threshold', async () => {
      const do1 = await runtime.getOrCreate('do-1', 'TestDO');

      await do1.state.storage.put('data', allocateMemory(96));
      // Now at critical

      // Should still allow operations on existing instance
      await expect(
        do1.state.storage.put('more', 'data')
      ).resolves.not.toThrow();
    });
  });
});
