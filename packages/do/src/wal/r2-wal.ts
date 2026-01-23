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

import type { R2Bucket, R2Object, R2ObjectBody } from '@cloudflare/workers-types';

// ============================================================================
// Logger Interface
// ============================================================================

/**
 * Logger interface for WAL operations
 *
 * Components can provide their own logger implementation or use
 * the default console-based logger.
 */
export interface WALLogger {
  debug(message: string, data?: Record<string, unknown>): void;
  info(message: string, data?: Record<string, unknown>): void;
  warn(message: string, data?: Record<string, unknown>): void;
  error(message: string, data?: Record<string, unknown>): void;
}

/**
 * Default logger that outputs structured JSON to console
 */
const defaultWALLogger: WALLogger = {
  debug: (message, data) => console.log(JSON.stringify({ timestamp: new Date().toISOString(), level: 'debug', service: 'openflare-wal', message, ...data })),
  info: (message, data) => console.log(JSON.stringify({ timestamp: new Date().toISOString(), level: 'info', service: 'openflare-wal', message, ...data })),
  warn: (message, data) => console.log(JSON.stringify({ timestamp: new Date().toISOString(), level: 'warn', service: 'openflare-wal', message, ...data })),
  error: (message, data) => console.log(JSON.stringify({ timestamp: new Date().toISOString(), level: 'error', service: 'openflare-wal', message, ...data })),
};
import {
  type TransactionLog,
  type TransactionLogConfig,
  type LogEntry,
  type LogSerializer,
  type RecoveryResult,
  LogCorruptionError,
  SequenceError,
  StorageError,
  defaultSerializer,
  verifyChecksum,
} from './transaction-log.js';

// ============================================================================
// Configuration
// ============================================================================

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

  /**
   * Logger for WAL operations. Uses structured JSON logging by default.
   */
  logger?: WALLogger;
}

/**
 * Metadata stored for the WAL
 */
interface WALMetadata {
  /** Last sequence number written */
  lastSequence: number;
  /** First sequence number in the log (after truncation) */
  firstSequence: number;
  /** Current segment number */
  currentSegment: number;
  /** Entries in current segment */
  entriesInCurrentSegment: number;
  /** Total approximate size in bytes */
  approximateSize: number;
  /** Last checkpoint sequence */
  lastCheckpointSequence: number | null;
  /** Created timestamp */
  createdAt: number;
  /** Last modified timestamp */
  updatedAt: number;
}

/**
 * Segment file header
 */
interface SegmentHeader {
  /** Segment number */
  segmentNumber: number;
  /** First sequence in this segment */
  firstSequence: number;
  /** Entry count in this segment */
  entryCount: number;
  /** Checksum of segment data */
  checksum: string;
  /** Whether segment is compressed */
  compressed: boolean;
}

// ============================================================================
// R2TransactionLog Implementation
// ============================================================================

/** Default entries per segment */
const DEFAULT_ENTRIES_PER_SEGMENT = 1000;

/** Default max entries before checkpoint */
const DEFAULT_MAX_ENTRIES_BEFORE_CHECKPOINT = 1000;

/** Default max size before checkpoint (10MB) */
const DEFAULT_MAX_SIZE_BEFORE_CHECKPOINT = 10 * 1024 * 1024;

/** Default write buffer size (entries to buffer before flush) */
const DEFAULT_WRITE_BUFFER_SIZE = 1;

/** Default write buffer timeout (0 = immediate flush) */
const DEFAULT_WRITE_BUFFER_TIMEOUT_MS = 0;

/** Default segment cache size */
const DEFAULT_SEGMENT_CACHE_SIZE = 2;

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
export class R2TransactionLog implements TransactionLog {
  private readonly _config: R2TransactionLogConfig;
  private readonly _bucket: R2Bucket;
  private readonly _doId: string;
  private readonly _basePath: string;
  private readonly _entriesPerSegment: number;
  private readonly _serializer: LogSerializer;
  private readonly _maxEntriesBeforeCheckpoint: number;
  private readonly _maxSizeBeforeCheckpoint: number;
  private readonly _verifyChecksums: boolean;
  private readonly _writeBufferSize: number;
  private readonly _writeBufferTimeoutMs: number;
  private readonly _segmentCacheSize: number;
  private readonly _logger: WALLogger;

  private _metadata: WALMetadata | null = null;
  private _currentSegmentBuffer: LogEntry[] = [];
  private _initialized = false;
  private _closed = false;

  // Performance optimization: track dirty state to avoid unnecessary writes
  private _metadataDirty = false;
  private _segmentDirty = false;

  // Performance optimization: buffer writes before flushing
  private _pendingEntries: LogEntry[] = [];
  private _flushTimer: ReturnType<typeof setTimeout> | null = null;
  private _flushPromise: Promise<void> | null = null;

  // Performance optimization: LRU cache for read segments
  private _segmentCache: Map<number, { entries: LogEntry[]; accessTime: number }> = new Map();

  // Performance metrics
  private _metrics = {
    appendCount: 0,
    flushCount: 0,
    segmentRotations: 0,
    cacheHits: 0,
    cacheMisses: 0,
  };

  /**
   * Create a new R2TransactionLog
   * @param config - Configuration options
   */
  constructor(config: R2TransactionLogConfig) {
    this._config = config;
    this._bucket = config.bucket;
    this._doId = config.doId;
    this._basePath = config.basePath || '';
    this._entriesPerSegment = config.entriesPerSegment ?? DEFAULT_ENTRIES_PER_SEGMENT;
    this._serializer = config.serializer ?? defaultSerializer;
    this._maxEntriesBeforeCheckpoint = config.maxEntriesBeforeCheckpoint ?? DEFAULT_MAX_ENTRIES_BEFORE_CHECKPOINT;
    this._maxSizeBeforeCheckpoint = config.maxSizeBeforeCheckpoint ?? DEFAULT_MAX_SIZE_BEFORE_CHECKPOINT;
    this._verifyChecksums = config.verifyChecksums ?? true;
    this._writeBufferSize = config.writeBufferSize ?? DEFAULT_WRITE_BUFFER_SIZE;
    this._writeBufferTimeoutMs = config.writeBufferTimeoutMs ?? DEFAULT_WRITE_BUFFER_TIMEOUT_MS;
    this._segmentCacheSize = config.segmentCacheSize ?? DEFAULT_SEGMENT_CACHE_SIZE;
    this._logger = config.logger ?? defaultWALLogger;
  }

  // ============================================================================
  // Path Helpers
  // ============================================================================

  /**
   * Get the base WAL path for this DO
   * @internal
   */
  private getWALPath(): string {
    const base = this._basePath ? `${this._basePath}/` : '';
    return `${base}do/${this._doId}/wal`;
  }

  /**
   * Get the metadata file path
   * @internal
   */
  private getMetadataPath(): string {
    return `${this.getWALPath()}/meta.json`;
  }

  /**
   * Get the segment file path for a given segment number
   * @internal
   */
  private getSegmentPath(segmentNumber: number): string {
    const padded = String(segmentNumber).padStart(10, '0');
    return `${this.getWALPath()}/segments/${padded}.log`;
  }

  /**
   * Get the checkpoint file path
   * @internal
   */
  private getCheckpointPath(sequence: number): string {
    return `${this.getWALPath()}/checkpoints/${sequence}.checkpoint`;
  }

  // ============================================================================
  // Initialization & Lifecycle
  // ============================================================================

  /**
   * Initialize the WAL, loading or creating metadata
   *
   * @throws {StorageError} If storage operation fails
   */
  async initialize(): Promise<void> {
    if (this._initialized) return;

    try {
      // Try to load existing metadata
      const metaObject = await this._bucket.get(this.getMetadataPath());

      if (metaObject) {
        const text = await metaObject.text();
        this._metadata = JSON.parse(text);
      } else {
        // Create new metadata
        this._metadata = {
          lastSequence: 0,
          firstSequence: 1,
          currentSegment: 1,
          entriesInCurrentSegment: 0,
          approximateSize: 0,
          lastCheckpointSequence: null,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        await this.saveMetadata();
      }

      // Load current segment buffer if exists
      await this.loadCurrentSegment();

      this._initialized = true;
    } catch (error) {
      throw new StorageError(`Failed to initialize WAL: ${(error as Error).message}`);
    }
  }

  /**
   * Ensure the WAL is initialized
   * @internal
   */
  private ensureInitialized(): void {
    if (!this._initialized) {
      throw new StorageError('WAL not initialized. Call initialize() first.');
    }
    if (this._closed) {
      throw new StorageError('WAL has been closed.');
    }
  }

  /**
   * Load the current segment buffer from storage
   * @internal
   */
  private async loadCurrentSegment(): Promise<void> {
    if (!this._metadata) return;

    const segmentPath = this.getSegmentPath(this._metadata.currentSegment);
    const segmentObject = await this._bucket.get(segmentPath);

    if (segmentObject) {
      const data = await segmentObject.arrayBuffer();
      const entries = this.deserializeSegment(new Uint8Array(data));
      this._currentSegmentBuffer = entries;
    }
  }

  /**
   * Save metadata to storage
   * @internal
   */
  private async saveMetadata(): Promise<void> {
    if (!this._metadata) return;

    this._metadata.updatedAt = Date.now();
    await this._bucket.put(
      this.getMetadataPath(),
      JSON.stringify(this._metadata, null, 2)
    );
    this._metadataDirty = false;
  }

  /**
   * Mark metadata as dirty (needs saving)
   * @internal
   */
  private markMetadataDirty(): void {
    this._metadataDirty = true;
  }

  /**
   * Save metadata only if dirty
   * @internal
   */
  private async saveMetadataIfDirty(): Promise<void> {
    if (this._metadataDirty) {
      await this.saveMetadata();
    }
  }

  // ============================================================================
  // Segment Serialization
  // ============================================================================

  /**
   * Serialize entries to a segment buffer
   * @internal
   */
  private serializeSegment(entries: LogEntry[]): Uint8Array {
    const lines: string[] = [];

    for (const entry of entries) {
      const serialized = this._serializer.serialize(entry);
      // Use base64 for binary safety - convert Uint8Array to string using Array.from
      lines.push(btoa(String.fromCharCode.apply(null, Array.from(serialized))));
    }

    const text = lines.join('\n');
    return new TextEncoder().encode(text);
  }

  /**
   * Deserialize a segment buffer to entries
   * @internal
   */
  private deserializeSegment(data: Uint8Array): LogEntry[] {
    const text = new TextDecoder().decode(data);
    const lines = text.split('\n').filter((line) => line.length > 0);
    const entries: LogEntry[] = [];

    for (const line of lines) {
      try {
        const bytes = Uint8Array.from(atob(line), (c) => c.charCodeAt(0));
        const entry = this._serializer.deserialize(bytes);
        entries.push(entry);
      } catch {
        // Skip corrupted entries during deserialization
        this._logger.warn('Skipping corrupted log entry', { doId: this._doId });
      }
    }

    return entries;
  }

  // ============================================================================
  // TransactionLog Interface Implementation
  // ============================================================================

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
  async append(entry: LogEntry, options?: { immediate?: boolean }): Promise<void> {
    this.ensureInitialized();
    this._metrics.appendCount++;

    // Validate sequence
    if (entry.sequence <= this._metadata!.lastSequence) {
      throw new SequenceError(
        `Sequence ${entry.sequence} must be greater than last sequence ${this._metadata!.lastSequence}`
      );
    }

    // Add to pending buffer
    this._pendingEntries.push(entry);

    // Update metadata in memory
    this._metadata!.lastSequence = entry.sequence;
    this._metadata!.entriesInCurrentSegment++;
    this.markMetadataDirty();

    // Calculate approximate entry size (cache for batch)
    const entrySize = this._serializer.serialize(entry).length;
    this._metadata!.approximateSize += entrySize;

    // Determine if we need to flush
    const shouldFlushImmediate = options?.immediate || this._writeBufferSize <= 1;
    const bufferFull = this._pendingEntries.length >= this._writeBufferSize;
    const segmentWillRotate = (this._currentSegmentBuffer.length + this._pendingEntries.length) >= this._entriesPerSegment;

    if (shouldFlushImmediate || bufferFull || segmentWillRotate) {
      await this.flushPendingEntries();
    } else if (this._writeBufferTimeoutMs > 0 && !this._flushTimer) {
      // Schedule a delayed flush
      this._flushTimer = setTimeout(() => {
        this._flushTimer = null;
        this.flushPendingEntries().catch((err) => {
          this._logger.error('Failed to flush pending entries', {
            doId: this._doId,
            error: err instanceof Error ? err.message : String(err),
          });
        });
      }, this._writeBufferTimeoutMs);
    }
  }

  /**
   * Flush pending entries to the segment buffer and storage
   * @internal
   */
  private async flushPendingEntries(): Promise<void> {
    if (this._pendingEntries.length === 0) return;

    // Clear any pending flush timer
    if (this._flushTimer) {
      clearTimeout(this._flushTimer);
      this._flushTimer = null;
    }

    // Move pending entries to segment buffer
    this._currentSegmentBuffer.push(...this._pendingEntries);
    this._pendingEntries = [];
    this._segmentDirty = true;

    // Check for segment rotation
    while (this._currentSegmentBuffer.length >= this._entriesPerSegment) {
      // Extract entries for the full segment
      const toFlush = this._currentSegmentBuffer.splice(0, this._entriesPerSegment);
      await this.flushSegment(this._metadata!.currentSegment, toFlush);

      // Rotate segment
      this._metadata!.currentSegment++;
      this._metadata!.entriesInCurrentSegment = this._currentSegmentBuffer.length;
      this._metrics.segmentRotations++;

      // Cache the rotated segment for potential reads
      this.cacheSegment(this._metadata!.currentSegment - 1, toFlush);
    }

    // Flush remaining entries if any
    if (this._segmentDirty && this._currentSegmentBuffer.length > 0) {
      await this.flushCurrentSegment();
    }

    // Save metadata once at the end
    await this.saveMetadataIfDirty();
  }

  /**
   * Append multiple entries atomically.
   *
   * Optimized for batch operations - serialization and size calculation
   * are performed in bulk, and only one metadata write is performed
   * at the end regardless of how many segments are rotated.
   */
  async appendBatch(entries: LogEntry[]): Promise<void> {
    this.ensureInitialized();

    if (entries.length === 0) return;

    this._metrics.appendCount += entries.length;

    // Validate sequences are consecutive
    let expectedSeq = this._metadata!.lastSequence + 1;
    for (const entry of entries) {
      if (entry.sequence !== expectedSeq) {
        throw new SequenceError(
          `Expected sequence ${expectedSeq}, got ${entry.sequence}`
        );
      }
      expectedSeq++;
    }

    // Pre-calculate total size in bulk (more cache-friendly)
    let totalSize = 0;
    const serializedSizes = new Array<number>(entries.length);
    for (let i = 0; i < entries.length; i++) {
      const size = this._serializer.serialize(entries[i]).length;
      serializedSizes[i] = size;
      totalSize += size;
    }

    // Update metadata in memory (single update)
    this._metadata!.lastSequence = entries[entries.length - 1].sequence;
    this._metadata!.entriesInCurrentSegment += entries.length;
    this._metadata!.approximateSize += totalSize;
    this.markMetadataDirty();

    // Add all to buffer
    this._currentSegmentBuffer.push(...entries);

    // Flush and rotate if needed - batch all segment writes
    const segmentsToFlush: Array<{ segmentNumber: number; entries: LogEntry[] }> = [];

    while (this._currentSegmentBuffer.length >= this._entriesPerSegment) {
      const toFlush = this._currentSegmentBuffer.splice(0, this._entriesPerSegment);
      segmentsToFlush.push({
        segmentNumber: this._metadata!.currentSegment,
        entries: toFlush,
      });
      this._metadata!.currentSegment++;
      this._metadata!.entriesInCurrentSegment = this._currentSegmentBuffer.length;
      this._metrics.segmentRotations++;
    }

    // Flush all full segments (could be parallelized if maxConcurrentWrites > 1)
    for (const segment of segmentsToFlush) {
      await this.flushSegment(segment.segmentNumber, segment.entries);
      // Cache the flushed segment
      this.cacheSegment(segment.segmentNumber, segment.entries);
    }

    // Flush remaining entries in current segment
    if (this._currentSegmentBuffer.length > 0) {
      await this.flushCurrentSegment();
    }

    // Save metadata once at the end
    await this.saveMetadataIfDirty();
  }

  /**
   * Flush the current segment to storage
   * @internal
   */
  private async flushCurrentSegment(): Promise<void> {
    if (this._currentSegmentBuffer.length === 0) return;

    await this.flushSegment(this._metadata!.currentSegment, this._currentSegmentBuffer);
    this._segmentDirty = false;
    this._metrics.flushCount++;
  }

  /**
   * Flush a specific segment to storage
   * @internal
   */
  private async flushSegment(segmentNumber: number, entries: LogEntry[]): Promise<void> {
    const segmentPath = this.getSegmentPath(segmentNumber);
    const data = this.serializeSegment(entries);

    await this._bucket.put(segmentPath, data);
    this._metrics.flushCount++;
  }

  /**
   * Rotate to a new segment (legacy method for compatibility)
   * @internal
   */
  private async rotateSegment(): Promise<void> {
    this._metadata!.currentSegment++;
    this._metadata!.entriesInCurrentSegment = 0;
    this._currentSegmentBuffer = [];
    this._metrics.segmentRotations++;
  }

  // ============================================================================
  // Segment Caching
  // ============================================================================

  /**
   * Cache a segment in memory for faster reads
   * @internal
   */
  private cacheSegment(segmentNumber: number, entries: LogEntry[]): void {
    // Evict oldest entries if cache is full
    if (this._segmentCache.size >= this._segmentCacheSize) {
      let oldestKey: number | null = null;
      let oldestTime = Infinity;
      this._segmentCache.forEach((value, key) => {
        if (value.accessTime < oldestTime) {
          oldestTime = value.accessTime;
          oldestKey = key;
        }
      });
      if (oldestKey !== null) {
        this._segmentCache.delete(oldestKey);
      }
    }

    this._segmentCache.set(segmentNumber, {
      entries: [...entries],
      accessTime: Date.now(),
    });
  }

  /**
   * Get a segment from cache
   * @internal
   */
  private getCachedSegment(segmentNumber: number): LogEntry[] | null {
    const cached = this._segmentCache.get(segmentNumber);
    if (cached) {
      cached.accessTime = Date.now();
      this._metrics.cacheHits++;
      return cached.entries;
    }
    this._metrics.cacheMisses++;
    return null;
  }

  /**
   * Clear the segment cache
   * @internal
   */
  private clearSegmentCache(): void {
    this._segmentCache.clear();
  }

  /**
   * Read log entries starting from a given sequence number.
   *
   * Uses segment caching to avoid repeated R2 fetches for recently
   * accessed segments during recovery operations.
   */
  async *read(from: number): AsyncIterable<LogEntry> {
    this.ensureInitialized();

    // Flush any pending entries to ensure we read the latest data
    if (this._pendingEntries.length > 0) {
      await this.flushPendingEntries();
    }

    // Find which segment to start from
    const firstSegment = Math.max(
      1,
      Math.floor((from - this._metadata!.firstSequence) / this._entriesPerSegment) + 1
    );

    // Iterate through segments
    for (let segmentNum = firstSegment; segmentNum <= this._metadata!.currentSegment; segmentNum++) {
      let entries: LogEntry[];

      if (segmentNum === this._metadata!.currentSegment) {
        // Use in-memory buffer for current segment
        entries = this._currentSegmentBuffer;
      } else {
        // Check cache first
        const cached = this.getCachedSegment(segmentNum);
        if (cached) {
          entries = cached;
        } else {
          // Load from storage
          const segmentPath = this.getSegmentPath(segmentNum);
          const segmentObject = await this._bucket.get(segmentPath);

          if (!segmentObject) {
            continue;
          }

          const data = await segmentObject.arrayBuffer();
          entries = this.deserializeSegment(new Uint8Array(data));

          // Cache for subsequent reads
          this.cacheSegment(segmentNum, entries);
        }
      }

      // Yield entries in order
      for (const entry of entries) {
        if (entry.sequence < from) continue;

        // Verify checksum if enabled
        if (this._verifyChecksums) {
          const valid = await verifyChecksum(entry);
          if (!valid) {
            throw new LogCorruptionError(
              `Checksum verification failed for entry ${entry.sequence}`,
              entry.sequence
            );
          }
        }

        yield entry;
      }
    }
  }

  /**
   * Truncate the log up to (and including) the given sequence number
   */
  async truncate(upTo: number): Promise<void> {
    this.ensureInitialized();

    if (upTo < this._metadata!.firstSequence) {
      // Nothing to truncate
      return;
    }

    // Calculate which segments to delete
    const firstSegmentToDelete = Math.floor(
      (this._metadata!.firstSequence - 1) / this._entriesPerSegment
    ) + 1;
    const lastSegmentToDelete = Math.floor((upTo - 1) / this._entriesPerSegment) + 1;

    // Delete old segments
    for (let segmentNum = firstSegmentToDelete; segmentNum <= lastSegmentToDelete; segmentNum++) {
      if (segmentNum >= this._metadata!.currentSegment) {
        // Don't delete current segment, just remove entries from buffer
        this._currentSegmentBuffer = this._currentSegmentBuffer.filter(
          (e) => e.sequence > upTo
        );
        break;
      }

      const segmentPath = this.getSegmentPath(segmentNum);
      await this._bucket.delete(segmentPath);
    }

    // Update metadata
    this._metadata!.firstSequence = upTo + 1;

    // Recalculate approximate size
    let newSize = 0;
    for (const entry of this._currentSegmentBuffer) {
      newSize += this._serializer.serialize(entry).length;
    }
    this._metadata!.approximateSize = newSize;

    await this.saveMetadata();
  }

  /**
   * Get the sequence number of the last entry in the log
   */
  async getLastSequence(): Promise<number> {
    this.ensureInitialized();
    return this._metadata!.lastSequence;
  }

  /**
   * Get the total number of entries in the log
   */
  async getEntryCount(): Promise<number> {
    this.ensureInitialized();
    return this._metadata!.lastSequence - this._metadata!.firstSequence + 1;
  }

  /**
   * Get the approximate size of the log in bytes
   */
  async getApproximateSize(): Promise<number> {
    this.ensureInitialized();
    return this._metadata!.approximateSize;
  }

  /**
   * Check if the log needs checkpointing
   */
  async needsCheckpoint(): Promise<boolean> {
    this.ensureInitialized();

    const entryCount = await this.getEntryCount();
    const size = await this.getApproximateSize();

    return (
      entryCount >= this._maxEntriesBeforeCheckpoint ||
      size >= this._maxSizeBeforeCheckpoint
    );
  }

  /**
   * Close the log and release resources.
   *
   * Ensures all pending entries are flushed to storage before closing.
   */
  async close(): Promise<void> {
    if (this._closed) return;

    // Clear any pending flush timer
    if (this._flushTimer) {
      clearTimeout(this._flushTimer);
      this._flushTimer = null;
    }

    // Flush any pending entries
    if (this._initialized && this._pendingEntries.length > 0) {
      await this.flushPendingEntries();
    }

    // Flush any remaining segment data
    if (this._initialized && this._currentSegmentBuffer.length > 0) {
      await this.flushCurrentSegment();
      await this.saveMetadataIfDirty();
    }

    // Clear caches
    this.clearSegmentCache();

    this._closed = true;
    this._initialized = false;
    this._currentSegmentBuffer = [];
    this._pendingEntries = [];
  }

  /**
   * Force flush all pending entries to storage.
   *
   * Call this to ensure all buffered entries are durably persisted.
   * Useful when write batching is enabled (writeBufferSize > 1).
   */
  async flush(): Promise<void> {
    this.ensureInitialized();
    await this.flushPendingEntries();
  }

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
  } {
    const totalCacheAccesses = this._metrics.cacheHits + this._metrics.cacheMisses;
    return {
      ...this._metrics,
      cacheHitRate: totalCacheAccesses > 0 ? this._metrics.cacheHits / totalCacheAccesses : 0,
      pendingEntries: this._pendingEntries.length,
      currentSegmentSize: this._currentSegmentBuffer.length,
    };
  }

  /**
   * Reset performance metrics.
   */
  resetMetrics(): void {
    this._metrics = {
      appendCount: 0,
      flushCount: 0,
      segmentRotations: 0,
      cacheHits: 0,
      cacheMisses: 0,
    };
  }

  // ============================================================================
  // Recovery Support
  // ============================================================================

  /**
   * Recover the WAL from storage.
   *
   * This scans all segments and verifies their integrity.
   * Use this after a crash to determine the consistent state.
   *
   * @returns Recovery result with statistics
   */
  async recover(): Promise<RecoveryResult> {
    await this.initialize();

    const result: RecoveryResult = {
      entriesRecovered: 0,
      lastSequence: 0,
      hasCorruption: false,
      corruptedSequences: [],
      lastCheckpointSequence: this._metadata!.lastCheckpointSequence,
    };

    // Scan all entries
    try {
      for await (const entry of this.read(this._metadata!.firstSequence)) {
        result.entriesRecovered++;
        result.lastSequence = entry.sequence;

        // Check for checkpoint entries
        if (entry.operation === 'checkpoint') {
          result.lastCheckpointSequence = entry.sequence;
        }
      }
    } catch (error) {
      if (error instanceof LogCorruptionError) {
        result.hasCorruption = true;
        // Try to extract sequence from error message
        const match = (error as Error).message.match(/entry (\d+)/);
        if (match) {
          result.corruptedSequences.push(parseInt(match[1], 10));
        }
      } else {
        throw error;
      }
    }

    return result;
  }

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
  async createCheckpoint(
    snapshotSequence: number,
    snapshotChecksum: string
  ): Promise<LogEntry> {
    this.ensureInitialized();

    const entry: LogEntry = {
      sequence: this._metadata!.lastSequence + 1,
      timestamp: Date.now(),
      operation: 'checkpoint',
      payload: {
        type: 'checkpoint',
        snapshotSequence,
        snapshotChecksum,
      },
      checksum: '', // Will be calculated
      doId: this._doId,
    };

    // Calculate checksum
    const encoder = new TextEncoder();
    const data = encoder.encode(JSON.stringify(entry.payload));
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    entry.checksum = Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    await this.append(entry);

    // Update checkpoint tracking
    this._metadata!.lastCheckpointSequence = entry.sequence;
    await this.saveMetadata();

    // Write checkpoint file for faster recovery
    await this._bucket.put(
      this.getCheckpointPath(entry.sequence),
      JSON.stringify({
        sequence: entry.sequence,
        snapshotSequence,
        snapshotChecksum,
        timestamp: entry.timestamp,
      })
    );

    return entry;
  }

  /**
   * Get the last checkpoint sequence number
   */
  async getLastCheckpoint(): Promise<number | null> {
    this.ensureInitialized();
    return this._metadata!.lastCheckpointSequence;
  }
}

// ============================================================================
// In-Memory Implementation for Testing
// ============================================================================

/**
 * In-memory TransactionLog implementation for testing.
 *
 * This implementation stores all entries in memory and does not
 * persist data. Use for unit tests and development only.
 */
export class InMemoryTransactionLog implements TransactionLog {
  private _entries: LogEntry[] = [];
  private _lastSequence = 0;
  private _firstSequence = 1;
  private readonly _doId: string;
  private readonly _maxEntriesBeforeCheckpoint: number;
  private readonly _maxSizeBeforeCheckpoint: number;
  private readonly _verifyChecksums: boolean;

  constructor(config: TransactionLogConfig) {
    this._doId = config.doId;
    this._maxEntriesBeforeCheckpoint = config.maxEntriesBeforeCheckpoint ?? DEFAULT_MAX_ENTRIES_BEFORE_CHECKPOINT;
    this._maxSizeBeforeCheckpoint = config.maxSizeBeforeCheckpoint ?? DEFAULT_MAX_SIZE_BEFORE_CHECKPOINT;
    this._verifyChecksums = config.verifyChecksums ?? true;
  }

  async append(entry: LogEntry): Promise<void> {
    if (entry.sequence <= this._lastSequence) {
      throw new SequenceError(
        `Sequence ${entry.sequence} must be greater than last sequence ${this._lastSequence}`
      );
    }

    this._entries.push(entry);
    this._lastSequence = entry.sequence;
  }

  async appendBatch(entries: LogEntry[]): Promise<void> {
    if (entries.length === 0) return;

    let expectedSeq = this._lastSequence + 1;
    for (const entry of entries) {
      if (entry.sequence !== expectedSeq) {
        throw new SequenceError(
          `Expected sequence ${expectedSeq}, got ${entry.sequence}`
        );
      }
      expectedSeq++;
    }

    this._entries.push(...entries);
    this._lastSequence = entries[entries.length - 1].sequence;
  }

  async *read(from: number): AsyncIterable<LogEntry> {
    for (const entry of this._entries) {
      if (entry.sequence < from) continue;
      if (entry.sequence < this._firstSequence) continue;

      if (this._verifyChecksums) {
        const valid = await verifyChecksum(entry);
        if (!valid) {
          throw new LogCorruptionError(
            `Checksum verification failed for entry ${entry.sequence}`,
            entry.sequence
          );
        }
      }

      yield entry;
    }
  }

  async truncate(upTo: number): Promise<void> {
    this._entries = this._entries.filter((e) => e.sequence > upTo);
    this._firstSequence = upTo + 1;
  }

  async getLastSequence(): Promise<number> {
    return this._lastSequence;
  }

  async getEntryCount(): Promise<number> {
    return this._entries.length;
  }

  async getApproximateSize(): Promise<number> {
    return this._entries.reduce(
      (size, entry) => size + JSON.stringify(entry).length,
      0
    );
  }

  async needsCheckpoint(): Promise<boolean> {
    const entryCount = await this.getEntryCount();
    const size = await this.getApproximateSize();

    return (
      entryCount >= this._maxEntriesBeforeCheckpoint ||
      size >= this._maxSizeBeforeCheckpoint
    );
  }

  async close(): Promise<void> {
    // No-op for in-memory implementation
  }

  /**
   * Clear all entries (for testing)
   */
  clear(): void {
    this._entries = [];
    this._lastSequence = 0;
    this._firstSequence = 1;
  }

  /**
   * Get all entries (for testing)
   */
  getEntries(): LogEntry[] {
    return [...this._entries];
  }
}
