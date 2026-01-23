/**
 * @openflare/runtime - Memory Monitoring and Eviction
 *
 * Provides memory pressure detection and LRU eviction policies
 * for Durable Object instances to prevent OOM crashes.
 */
import { EventEmitter } from 'events';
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
export declare class MemoryMonitor extends EventEmitter {
    readonly warningThreshold: number;
    readonly criticalThreshold: number;
    readonly evictionTarget: number;
    readonly maxMemoryBytes: number;
    readonly autoEvict: boolean;
    readonly evictionPolicy: 'lru';
    private readonly _instances;
    private _totalMemoryUsed;
    private _highWaterMark;
    private _lastPressure;
    /**
     * Create a new MemoryMonitor
     * @param config - Memory monitor configuration
     */
    constructor(config?: MemoryMonitorConfig);
    /**
     * Validate threshold configuration
     * @throws {Error} If thresholds are invalid
     */
    private validateThresholds;
    /**
     * Get total memory currently used
     */
    get totalMemoryUsed(): number;
    /**
     * Track memory usage for a DO instance
     * @param id - Instance ID
     * @param memoryBytes - Memory usage in bytes
     */
    trackInstance(id: string, memoryBytes: number): void;
    /**
     * Stop tracking a DO instance
     * @param id - Instance ID
     */
    untrackInstance(id: string): void;
    /**
     * Get memory usage for a specific instance
     * @param id - Instance ID
     * @returns Memory in bytes, or undefined if not tracked
     */
    getInstanceMemory(id: string): number | undefined;
    /**
     * Get list of all tracked instances
     */
    getTrackedInstances(): InstanceMetadata[];
    /**
     * Record access to a DO instance (for LRU tracking)
     * @param id - Instance ID
     */
    recordAccess(id: string): void;
    /**
     * Get last access time for an instance
     * @param id - Instance ID
     * @returns Timestamp of last access, or undefined if not tracked
     */
    getLastAccessTime(id: string): number | undefined;
    /**
     * Get current memory usage as percentage (0-1)
     */
    getMemoryUsagePercent(): number;
    /**
     * Get current memory pressure level
     */
    getMemoryPressure(): MemoryPressure;
    /**
     * Check memory pressure and emit events if thresholds crossed
     */
    private checkPressure;
    /**
     * Get eviction candidates in LRU order
     * @param count - Number of candidates to return
     * @returns Array of instances, ordered by least recently used first
     */
    getEvictionCandidates(count: number): EvictionCandidate[];
    /**
     * Calculate bytes that need to be freed to reach target usage
     * @param targetPercent - Target usage percentage (0-1)
     * @returns Bytes to free
     */
    calculateBytesToFree(targetPercent: number): number;
    /**
     * Select instances to evict to free a target amount of memory
     * @param bytesToFree - Amount of memory to free in bytes
     * @returns Array of instances to evict, in LRU order
     */
    selectInstancesForEviction(bytesToFree: number): EvictionCandidate[];
    /**
     * Get comprehensive memory metrics
     */
    getMetrics(): MemoryMetrics;
    /**
     * Get size distribution statistics
     */
    getSizeDistribution(): SizeDistribution;
}
export {};
//# sourceMappingURL=memory-monitor.d.ts.map