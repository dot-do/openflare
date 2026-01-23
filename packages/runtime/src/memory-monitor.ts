/**
 * @openflare/runtime - Memory Monitoring and Eviction
 *
 * Provides memory pressure detection and LRU eviction policies
 * for Durable Object instances to prevent OOM crashes.
 */

import { EventEmitter } from 'events';

// ============================================================================
// Types
// ============================================================================

/**
 * Configuration for the MemoryMonitor
 */
export interface MemoryMonitorConfig {
  /** Warning threshold as percentage (0-1). Default: 0.8 (80%) */
  warningThreshold?: number;

  /** Critical threshold as percentage (0-1). Default: 0.95 (95%) */
  criticalThreshold?: number;

  /** Target usage percentage after eviction (0-1). Default: 0.7 (70%) */
  evictionTarget?: number;

  /** Maximum memory in bytes. Default: estimate from runtime */
  maxMemoryBytes?: number;

  /** Whether to automatically evict at critical threshold. Default: true */
  autoEvict?: boolean;

  /** Eviction policy. Default: 'lru' */
  evictionPolicy?: 'lru';
}

/**
 * Memory pressure levels
 */
export type MemoryPressure = 'normal' | 'warning' | 'critical';

/**
 * Tracked instance metadata
 */
interface InstanceMetadata {
  id: string;
  memoryBytes: number;
  lastAccessTime: number;
}

/**
 * Memory metrics
 */
export interface MemoryMetrics {
  totalMemoryUsed: number;
  maxMemoryBytes: number;
  usagePercent: number;
  pressure: MemoryPressure;
  instanceCount: number;
  highWaterMark: number;
  largestInstance?: {
    id: string;
    memoryBytes: number;
  };
}

/**
 * Size distribution statistics
 */
export interface SizeDistribution {
  min: number;
  max: number;
  mean: number;
  median: number;
  p95: number;
}

/**
 * Eviction candidate
 */
export interface EvictionCandidate {
  id: string;
  memoryBytes: number;
  lastAccessTime: number;
}

// ============================================================================
// MemoryMonitor
// ============================================================================

/**
 * Memory Monitor - Tracks memory usage and manages eviction policies
 *
 * Features:
 * - Configurable warning/critical thresholds
 * - Memory tracking per DO instance
 * - LRU eviction policy
 * - Event emission for pressure states
 * - Metrics exposure
 */
export class MemoryMonitor extends EventEmitter {
  readonly warningThreshold: number;
  readonly criticalThreshold: number;
  readonly evictionTarget: number;
  readonly maxMemoryBytes: number;
  readonly autoEvict: boolean;
  readonly evictionPolicy: 'lru';

  private readonly _instances: Map<string, InstanceMetadata> = new Map();
  private _totalMemoryUsed: number = 0;
  private _highWaterMark: number = 0;
  private _lastPressure: MemoryPressure = 'normal';

  /**
   * Create a new MemoryMonitor
   * @param config - Memory monitor configuration
   */
  constructor(config: MemoryMonitorConfig = {}) {
    super();

    this.warningThreshold = config.warningThreshold ?? 0.8;
    this.criticalThreshold = config.criticalThreshold ?? 0.95;
    this.evictionTarget = config.evictionTarget ?? 0.7;
    this.autoEvict = config.autoEvict ?? true;
    this.evictionPolicy = config.evictionPolicy ?? 'lru';

    // Estimate max memory if not provided (use 1GB as default)
    this.maxMemoryBytes = config.maxMemoryBytes ?? 1024 * 1024 * 1024;

    // Validate thresholds
    this.validateThresholds();
  }

  /**
   * Validate threshold configuration
   * @throws {Error} If thresholds are invalid
   */
  private validateThresholds(): void {
    if (this.warningThreshold < 0 || this.warningThreshold > 1) {
      throw new Error('warningThreshold must be between 0 and 1');
    }

    if (this.criticalThreshold < 0 || this.criticalThreshold > 1) {
      throw new Error('criticalThreshold must be between 0 and 1');
    }

    if (this.warningThreshold >= this.criticalThreshold) {
      throw new Error('warningThreshold must be less than criticalThreshold');
    }

    if (this.evictionTarget < 0 || this.evictionTarget > 1) {
      throw new Error('evictionTarget must be between 0 and 1');
    }
  }

  /**
   * Get total memory currently used
   */
  get totalMemoryUsed(): number {
    return this._totalMemoryUsed;
  }

  /**
   * Track memory usage for a DO instance
   * @param id - Instance ID
   * @param memoryBytes - Memory usage in bytes
   */
  trackInstance(id: string, memoryBytes: number): void {
    const existing = this._instances.get(id);
    const previousMemory = existing?.memoryBytes ?? 0;

    // Update or create instance metadata
    this._instances.set(id, {
      id,
      memoryBytes,
      lastAccessTime: existing?.lastAccessTime ?? Date.now(),
    });

    // Update total memory
    this._totalMemoryUsed = this._totalMemoryUsed - previousMemory + memoryBytes;

    // Update high water mark
    if (this._totalMemoryUsed > this._highWaterMark) {
      this._highWaterMark = this._totalMemoryUsed;
    }

    // Check pressure and emit events
    this.checkPressure();
  }

  /**
   * Stop tracking a DO instance
   * @param id - Instance ID
   */
  untrackInstance(id: string): void {
    const instance = this._instances.get(id);
    if (instance) {
      this._totalMemoryUsed -= instance.memoryBytes;
      this._instances.delete(id);
    }
  }

  /**
   * Get memory usage for a specific instance
   * @param id - Instance ID
   * @returns Memory in bytes, or undefined if not tracked
   */
  getInstanceMemory(id: string): number | undefined {
    return this._instances.get(id)?.memoryBytes;
  }

  /**
   * Get list of all tracked instances
   */
  getTrackedInstances(): InstanceMetadata[] {
    return Array.from(this._instances.values());
  }

  /**
   * Record access to a DO instance (for LRU tracking)
   * @param id - Instance ID
   */
  recordAccess(id: string): void {
    const instance = this._instances.get(id);
    if (instance) {
      instance.lastAccessTime = Date.now();
    }
  }

  /**
   * Get last access time for an instance
   * @param id - Instance ID
   * @returns Timestamp of last access, or undefined if not tracked
   */
  getLastAccessTime(id: string): number | undefined {
    return this._instances.get(id)?.lastAccessTime;
  }

  /**
   * Get current memory usage as percentage (0-1)
   */
  getMemoryUsagePercent(): number {
    return this._totalMemoryUsed / this.maxMemoryBytes;
  }

  /**
   * Get current memory pressure level
   */
  getMemoryPressure(): MemoryPressure {
    const percent = this.getMemoryUsagePercent();

    if (percent >= this.criticalThreshold) {
      return 'critical';
    } else if (percent >= this.warningThreshold) {
      return 'warning';
    } else {
      return 'normal';
    }
  }

  /**
   * Check memory pressure and emit events if thresholds crossed
   */
  private checkPressure(): void {
    const currentPressure = this.getMemoryPressure();
    const usagePercent = this.getMemoryUsagePercent();

    // Emit events when crossing thresholds
    if (currentPressure !== this._lastPressure) {
      if (currentPressure === 'warning') {
        this.emit('warning', {
          pressure: 'warning',
          usagePercent,
          totalMemory: this._totalMemoryUsed,
        });
      } else if (currentPressure === 'critical') {
        this.emit('critical', {
          pressure: 'critical',
          usagePercent,
          totalMemory: this._totalMemoryUsed,
        });
      }

      this._lastPressure = currentPressure;
    }
  }

  /**
   * Get eviction candidates in LRU order
   * @param count - Number of candidates to return
   * @returns Array of instances, ordered by least recently used first
   */
  getEvictionCandidates(count: number): EvictionCandidate[] {
    const instances = Array.from(this._instances.values());

    // Sort by last access time (oldest first)
    instances.sort((a, b) => a.lastAccessTime - b.lastAccessTime);

    return instances.slice(0, count).map(i => ({
      id: i.id,
      memoryBytes: i.memoryBytes,
      lastAccessTime: i.lastAccessTime,
    }));
  }

  /**
   * Calculate bytes that need to be freed to reach target usage
   * @param targetPercent - Target usage percentage (0-1)
   * @returns Bytes to free
   */
  calculateBytesToFree(targetPercent: number): number {
    const targetBytes = this.maxMemoryBytes * targetPercent;
    const bytesToFree = this._totalMemoryUsed - targetBytes;
    return Math.max(0, bytesToFree);
  }

  /**
   * Select instances to evict to free a target amount of memory
   * @param bytesToFree - Amount of memory to free in bytes
   * @returns Array of instances to evict, in LRU order
   */
  selectInstancesForEviction(bytesToFree: number): EvictionCandidate[] {
    const instances = Array.from(this._instances.values());

    // Sort by last access time (oldest first)
    instances.sort((a, b) => a.lastAccessTime - b.lastAccessTime);

    const toEvict: EvictionCandidate[] = [];
    let freedBytes = 0;

    for (const instance of instances) {
      if (freedBytes >= bytesToFree) {
        break;
      }

      toEvict.push({
        id: instance.id,
        memoryBytes: instance.memoryBytes,
        lastAccessTime: instance.lastAccessTime,
      });

      freedBytes += instance.memoryBytes;
    }

    return toEvict;
  }

  /**
   * Get comprehensive memory metrics
   */
  getMetrics(): MemoryMetrics {
    const instances = Array.from(this._instances.values());

    let largestInstance: { id: string; memoryBytes: number } | undefined;
    if (instances.length > 0) {
      const largest = instances.reduce((max, inst) =>
        inst.memoryBytes > max.memoryBytes ? inst : max
      );
      largestInstance = {
        id: largest.id,
        memoryBytes: largest.memoryBytes,
      };
    }

    return {
      totalMemoryUsed: this._totalMemoryUsed,
      maxMemoryBytes: this.maxMemoryBytes,
      usagePercent: this.getMemoryUsagePercent(),
      pressure: this.getMemoryPressure(),
      instanceCount: this._instances.size,
      highWaterMark: this._highWaterMark,
      largestInstance,
    };
  }

  /**
   * Get size distribution statistics
   */
  getSizeDistribution(): SizeDistribution {
    const instances = Array.from(this._instances.values());

    if (instances.length === 0) {
      return {
        min: 0,
        max: 0,
        mean: 0,
        median: 0,
        p95: 0,
      };
    }

    const sizes = instances.map(i => i.memoryBytes).sort((a, b) => a - b);

    const min = sizes[0];
    const max = sizes[sizes.length - 1];
    const mean = sizes.reduce((sum, size) => sum + size, 0) / sizes.length;
    const median = sizes[Math.floor(sizes.length / 2)];
    const p95 = sizes[Math.floor(sizes.length * 0.95)];

    return {
      min,
      max,
      mean,
      median,
      p95,
    };
  }
}
