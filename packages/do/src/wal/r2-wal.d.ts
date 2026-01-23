/**
 * R2TransactionLog - R2-backed Write-Ahead Log implementation
 *
 * Stores log entries in Cloudflare R2 for durability.
 * Uses a segment-based storage format for efficient append and read operations.
 *
 * Storage layout:
 * ```
 * {basePath}/do/{doId}/wal/
 * ├── segments/
 * │   ├── 0000000001.log  # Entries 1-1000
 * │   ├── 0000000002.log  # Entries 1001-2000
 * │   └── ...
 * ├── meta.json           # Log metadata (last sequence, etc.)
 * └── checkpoints/
 *     └── {sequence}.checkpoint
 * ```
 *
 * @module @openflare/do/wal
 */
import type { R2Bucket } from '@cloudflare/workers-types';
import { type TransactionLog, type TransactionLogConfig, type LogEntry, type RecoveryResult } from './transaction-log.js';
/**
 * Configuration options for R2TransactionLog
 */
export interface R2TransactionLogConfig extends TransactionLogConfig {
    /** R2 bucket for storage */
    bucket: R2Bucket;
    /** Base path within bucket (default: '') */
    basePath?: string;
    /** Entries per segment file (default: 1000) */
    entriesPerSegment?: number;
    /** Enable compression for segments (default: false) */
    enableCompression?: boolean;
    /** Maximum concurrent writes (default: 1) */
    maxConcurrentWrites?: number;
    /**
     * Number of entries to buffer before flushing to storage (default: 1).
     * Higher values improve write throughput but increase data loss risk on crash.
     * Set to 1 for maximum durability (flush every write).
     */
    writeBufferSize?: number;
    /**
     * Maximum time in ms to buffer writes before flushing (default: 0).
     * Set to 0 for immediate flush. Use with writeBufferSize for batching.
     */
    writeBufferTimeoutMs?: number;
    /**
     * Number of segments to cache in memory for faster reads (default: 2).
     * Cached segments avoid R2 fetches during recovery/read operations.
     */
    segmentCacheSize?: number;
}
/**
 * R2-backed Write-Ahead Log implementation.
 *
 * Features:
 * - Segment-based storage for efficient append and read
 * - Automatic segment rotation
 * - Metadata caching for performance
 * - Checksum verification on read
 * - Crash recovery support
 *
 * @example
 * ```typescript
 * const log = new R2TransactionLog({
 *   doId: 'my-do-id',
 *   bucket: env.R2_BUCKET,
 *   basePath: 'state',
 * });
 *
 * // Initialize (required before use)
 * await log.initialize();
 *
 * // Append an entry
 * await log.append({
 *   sequence: 1,
 *   timestamp: Date.now(),
 *   operation: 'put',
 *   payload: { type: 'put', key: 'foo', value: 'bar' },
 *   checksum: '...',
 *   doId: 'my-do-id',
 * });
 *
 * // Read for recovery
 * for await (const entry of log.read(0)) {
 *   await applyEntry(entry);
 * }
 *
 * // Cleanup
 * await log.close();
 * ```
 */
export declare class R2TransactionLog implements TransactionLog {
    private readonly _config;
    private readonly _bucket;
    private readonly _doId;
    private readonly _basePath;
    private readonly _entriesPerSegment;
    private readonly _serializer;
    private readonly _maxEntriesBeforeCheckpoint;
    private readonly _maxSizeBeforeCheckpoint;
    private readonly _verifyChecksums;
    private readonly _writeBufferSize;
    private readonly _writeBufferTimeoutMs;
    private readonly _segmentCacheSize;
    private _metadata;
    private _currentSegmentBuffer;
    private _initialized;
    private _closed;
    private _metadataDirty;
    private _segmentDirty;
    private _pendingEntries;
    private _flushTimer;
    private _flushPromise;
    private _segmentCache;
    private _metrics;
    /**
     * Create a new R2TransactionLog
     * @param config - Configuration options
     */
    constructor(config: R2TransactionLogConfig);
    /**
     * Get the base WAL path for this DO
     * @internal
     */
    private getWALPath;
    /**
     * Get the metadata file path
     * @internal
     */
    private getMetadataPath;
    /**
     * Get the segment file path for a given segment number
     * @internal
     */
    private getSegmentPath;
    /**
     * Get the checkpoint file path
     * @internal
     */
    private getCheckpointPath;
    /**
     * Initialize the WAL, loading or creating metadata
     *
     * @throws {StorageError} If storage operation fails
     */
    initialize(): Promise<void>;
    /**
     * Ensure the WAL is initialized
     * @internal
     */
    private ensureInitialized;
    /**
     * Load the current segment buffer from storage
     * @internal
     */
    private loadCurrentSegment;
    /**
     * Save metadata to storage
     * @internal
     */
    private saveMetadata;
    /**
     * Mark metadata as dirty (needs saving)
     * @internal
     */
    private markMetadataDirty;
    /**
     * Save metadata only if dirty
     * @internal
     */
    private saveMetadataIfDirty;
    /**
     * Serialize entries to a segment buffer
     * @internal
     */
    private serializeSegment;
    /**
     * Deserialize a segment buffer to entries
     * @internal
     */
    private deserializeSegment;
    /**
     * Append a new entry to the log.
     *
     * When writeBufferSize > 1, entries are buffered in memory until:
     * - Buffer reaches writeBufferSize entries
     * - writeBufferTimeoutMs expires (if > 0)
     * - flush() is called explicitly
     * - A segment rotation is needed
     *
     * @param entry - The entry to append
     * @param options - Optional append options
     */
    append(entry: LogEntry, options?: {
        immediate?: boolean;
    }): Promise<void>;
    /**
     * Flush pending entries to the segment buffer and storage
     * @internal
     */
    private flushPendingEntries;
    /**
     * Append multiple entries atomically.
     *
     * Optimized for batch operations - serialization and size calculation
     * are performed in bulk, and only one metadata write is performed
     * at the end regardless of how many segments are rotated.
     */
    appendBatch(entries: LogEntry[]): Promise<void>;
    /**
     * Flush the current segment to storage
     * @internal
     */
    private flushCurrentSegment;
    /**
     * Flush a specific segment to storage
     * @internal
     */
    private flushSegment;
    /**
     * Rotate to a new segment (legacy method for compatibility)
     * @internal
     */
    private rotateSegment;
    /**
     * Cache a segment in memory for faster reads
     * @internal
     */
    private cacheSegment;
    /**
     * Get a segment from cache
     * @internal
     */
    private getCachedSegment;
    /**
     * Clear the segment cache
     * @internal
     */
    private clearSegmentCache;
    /**
     * Read log entries starting from a given sequence number.
     *
     * Uses segment caching to avoid repeated R2 fetches for recently
     * accessed segments during recovery operations.
     */
    read(from: number): AsyncIterable<LogEntry>;
    /**
     * Truncate the log up to (and including) the given sequence number
     */
    truncate(upTo: number): Promise<void>;
    /**
     * Get the sequence number of the last entry in the log
     */
    getLastSequence(): Promise<number>;
    /**
     * Get the total number of entries in the log
     */
    getEntryCount(): Promise<number>;
    /**
     * Get the approximate size of the log in bytes
     */
    getApproximateSize(): Promise<number>;
    /**
     * Check if the log needs checkpointing
     */
    needsCheckpoint(): Promise<boolean>;
    /**
     * Close the log and release resources.
     *
     * Ensures all pending entries are flushed to storage before closing.
     */
    close(): Promise<void>;
    /**
     * Force flush all pending entries to storage.
     *
     * Call this to ensure all buffered entries are durably persisted.
     * Useful when write batching is enabled (writeBufferSize > 1).
     */
    flush(): Promise<void>;
    /**
     * Get performance metrics for monitoring.
     *
     * @returns Object containing append count, flush count, segment rotations,
     *          and cache hit/miss statistics
     */
    getMetrics(): {
        appendCount: number;
        flushCount: number;
        segmentRotations: number;
        cacheHits: number;
        cacheMisses: number;
        cacheHitRate: number;
        pendingEntries: number;
        currentSegmentSize: number;
    };
    /**
     * Reset performance metrics.
     */
    resetMetrics(): void;
    /**
     * Recover the WAL from storage.
     *
     * This scans all segments and verifies their integrity.
     * Use this after a crash to determine the consistent state.
     *
     * @returns Recovery result with statistics
     */
    recover(): Promise<RecoveryResult>;
    /**
     * Create a checkpoint marker in the log.
     *
     * This marks a point where the state has been durably persisted
     * elsewhere (e.g., to Iceberg). Entries before the checkpoint
     * can be safely truncated.
     *
     * @param snapshotSequence - The sequence number of the snapshot
     * @param snapshotChecksum - SHA-256 checksum of the snapshot data
     * @returns The checkpoint log entry
     */
    createCheckpoint(snapshotSequence: number, snapshotChecksum: string): Promise<LogEntry>;
    /**
     * Get the last checkpoint sequence number
     */
    getLastCheckpoint(): Promise<number | null>;
}
/**
 * In-memory TransactionLog implementation for testing.
 *
 * This implementation stores all entries in memory and does not
 * persist data. Use for unit tests and development only.
 */
export declare class InMemoryTransactionLog implements TransactionLog {
    private _entries;
    private _lastSequence;
    private _firstSequence;
    private readonly _doId;
    private readonly _maxEntriesBeforeCheckpoint;
    private readonly _maxSizeBeforeCheckpoint;
    private readonly _verifyChecksums;
    constructor(config: TransactionLogConfig);
    append(entry: LogEntry): Promise<void>;
    appendBatch(entries: LogEntry[]): Promise<void>;
    read(from: number): AsyncIterable<LogEntry>;
    truncate(upTo: number): Promise<void>;
    getLastSequence(): Promise<number>;
    getEntryCount(): Promise<number>;
    getApproximateSize(): Promise<number>;
    needsCheckpoint(): Promise<boolean>;
    close(): Promise<void>;
    /**
     * Clear all entries (for testing)
     */
    clear(): void;
    /**
     * Get all entries (for testing)
     */
    getEntries(): LogEntry[];
}
//# sourceMappingURL=r2-wal.d.ts.map