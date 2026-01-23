/**
 * TransactionLog - Write-Ahead Log interface for state durability
 *
 * Provides durability guarantees for StatelessDOState by logging
 * all state mutations before applying them. On crash recovery,
 * the log is replayed to restore consistent state.
 *
 * @module @openflare/do/wal
 */

import { OpenFlareError, type OpenFlareErrorOptions } from '@openflare/errors';

// ============================================================================
// Error Types
// ============================================================================

/**
 * Base error class for WAL-related errors
 */
export class WALError extends OpenFlareError {
  constructor(message: string, code: string, options?: OpenFlareErrorOptions) {
    super(message, code, options);
    this.name = 'WALError';
  }
}

/**
 * Error thrown when log is corrupted or invalid
 */
export class LogCorruptionError extends WALError {
  /** The sequence number where corruption was detected */
  readonly sequence: number;

  constructor(message: string, sequence: number, options?: OpenFlareErrorOptions) {
    super(message, 'WAL_CORRUPTION', {
      ...options,
      details: {
        sequence,
        ...options?.details,
      },
    });
    this.name = 'LogCorruptionError';
    this.sequence = sequence;
  }
}

/**
 * Error thrown when sequence number is invalid
 */
export class SequenceError extends WALError {
  constructor(message: string, options?: OpenFlareErrorOptions) {
    super(message, 'WAL_SEQUENCE_ERROR', options);
    this.name = 'SequenceError';
  }
}

/**
 * Error thrown when storage operations fail
 */
export class StorageError extends WALError {
  constructor(message: string, options?: OpenFlareErrorOptions) {
    super(message, 'WAL_STORAGE_ERROR', options);
    this.name = 'StorageError';
  }
}

// ============================================================================
// Log Entry Types
// ============================================================================

/**
 * Types of operations that can be logged
 */
export type LogOperationType =
  | 'put'        // Single key-value put
  | 'put_multi'  // Multiple key-value puts
  | 'delete'     // Single key delete
  | 'delete_multi' // Multiple key deletes
  | 'delete_all' // Delete all entries
  | 'sql_exec'   // SQL execution
  | 'checkpoint' // Checkpoint marker
  | 'transaction_begin'  // Transaction start
  | 'transaction_commit' // Transaction commit
  | 'transaction_rollback'; // Transaction rollback

/**
 * A single entry in the transaction log
 */
export interface LogEntry {
  /** Monotonically increasing sequence number */
  sequence: number;

  /** Timestamp when the entry was created */
  timestamp: number;

  /** Type of operation */
  operation: LogOperationType;

  /** Operation payload (type depends on operation) */
  payload: LogPayload;

  /** Checksum for integrity verification (hex-encoded) */
  checksum: string;

  /** Optional transaction ID for grouped operations */
  transactionId?: string;

  /** Durable Object ID this entry belongs to */
  doId: string;
}

/**
 * Payload types for different operations
 */
export type LogPayload =
  | PutPayload
  | PutMultiPayload
  | DeletePayload
  | DeleteMultiPayload
  | DeleteAllPayload
  | SqlExecPayload
  | CheckpointPayload
  | TransactionPayload;

/**
 * Payload for 'put' operation
 */
export interface PutPayload {
  type: 'put';
  key: string;
  value: unknown;
}

/**
 * Payload for 'put_multi' operation
 */
export interface PutMultiPayload {
  type: 'put_multi';
  entries: Array<{ key: string; value: unknown }>;
}

/**
 * Payload for 'delete' operation
 */
export interface DeletePayload {
  type: 'delete';
  key: string;
}

/**
 * Payload for 'delete_multi' operation
 */
export interface DeleteMultiPayload {
  type: 'delete_multi';
  keys: string[];
}

/**
 * Payload for 'delete_all' operation
 */
export interface DeleteAllPayload {
  type: 'delete_all';
}

/**
 * Payload for 'sql_exec' operation
 */
export interface SqlExecPayload {
  type: 'sql_exec';
  query: string;
  params?: unknown[];
}

/**
 * Payload for 'checkpoint' operation
 */
export interface CheckpointPayload {
  type: 'checkpoint';
  /** Snapshot sequence number this checkpoint represents */
  snapshotSequence: number;
  /** SHA-256 checksum of the snapshot data */
  snapshotChecksum: string;
}

/**
 * Payload for transaction operations
 */
export interface TransactionPayload {
  type: 'transaction';
  action: 'begin' | 'commit' | 'rollback';
  transactionId: string;
}

// ============================================================================
// TransactionLog Interface
// ============================================================================

/**
 * Configuration options for TransactionLog implementations
 */
export interface TransactionLogConfig {
  /** Durable Object ID this log is for */
  doId: string;

  /** Maximum entries before forcing a checkpoint (default: 1000) */
  maxEntriesBeforeCheckpoint?: number;

  /** Maximum log size in bytes before forcing a checkpoint (default: 10MB) */
  maxSizeBeforeCheckpoint?: number;

  /** Whether to verify checksums on read (default: true) */
  verifyChecksums?: boolean;

  /** Custom serializer for log entries */
  serializer?: LogSerializer;
}

/**
 * Interface for custom serialization of log entries
 */
export interface LogSerializer {
  /** Serialize a log entry to bytes */
  serialize(entry: LogEntry): Uint8Array;

  /** Deserialize bytes to a log entry */
  deserialize(data: Uint8Array): LogEntry;
}

/**
 * Result of a recovery operation
 */
export interface RecoveryResult {
  /** Number of entries recovered */
  entriesRecovered: number;

  /** Last valid sequence number */
  lastSequence: number;

  /** Whether any entries were corrupted/skipped */
  hasCorruption: boolean;

  /** Corrupted sequence numbers (if any) */
  corruptedSequences: number[];

  /** Last checkpoint sequence (if found) */
  lastCheckpointSequence: number | null;
}

/**
 * Write-Ahead Log interface for state durability.
 *
 * Implementations must guarantee:
 * 1. Entries are durably stored before append() returns
 * 2. Sequence numbers are monotonically increasing
 * 3. Entries can be read in order from any starting point
 * 4. Truncation removes all entries up to (and including) the given sequence
 *
 * @example
 * ```typescript
 * const log = new R2TransactionLog({
 *   doId: 'my-do-id',
 *   bucket: r2Bucket,
 * });
 *
 * // Append entries
 * await log.append({
 *   sequence: 1,
 *   timestamp: Date.now(),
 *   operation: 'put',
 *   payload: { type: 'put', key: 'foo', value: 'bar' },
 *   checksum: '...',
 *   doId: 'my-do-id',
 * });
 *
 * // Read entries for recovery
 * for await (const entry of log.read(0)) {
 *   console.log(entry);
 * }
 *
 * // Truncate old entries after checkpoint
 * await log.truncate(100);
 * ```
 */
export interface TransactionLog {
  /**
   * Append a new entry to the log.
   *
   * This operation must be durable - when it returns, the entry
   * is guaranteed to survive crashes.
   *
   * @param entry - The log entry to append
   * @throws {SequenceError} If sequence is not greater than last sequence
   * @throws {StorageError} If storage operation fails
   */
  append(entry: LogEntry): Promise<void>;

  /**
   * Append multiple entries atomically.
   *
   * Either all entries are appended or none are.
   *
   * @param entries - The log entries to append (must have consecutive sequences)
   * @throws {SequenceError} If sequences are not consecutive or not greater than last
   * @throws {StorageError} If storage operation fails
   */
  appendBatch(entries: LogEntry[]): Promise<void>;

  /**
   * Read log entries starting from a given sequence number.
   *
   * Entries are yielded in sequence order.
   *
   * @param from - Starting sequence number (inclusive)
   * @yields Log entries in order
   * @throws {LogCorruptionError} If entry data is corrupted
   */
  read(from: number): AsyncIterable<LogEntry>;

  /**
   * Truncate the log up to (and including) the given sequence number.
   *
   * This is typically called after a successful checkpoint to free space.
   *
   * @param upTo - Truncate all entries with sequence <= this value
   * @throws {StorageError} If storage operation fails
   */
  truncate(upTo: number): Promise<void>;

  /**
   * Get the sequence number of the last entry in the log.
   *
   * @returns The last sequence number, or 0 if the log is empty
   * @throws {StorageError} If storage operation fails
   */
  getLastSequence(): Promise<number>;

  /**
   * Get the total number of entries in the log.
   *
   * @returns Number of entries
   * @throws {StorageError} If storage operation fails
   */
  getEntryCount(): Promise<number>;

  /**
   * Get the approximate size of the log in bytes.
   *
   * @returns Approximate size in bytes
   * @throws {StorageError} If storage operation fails
   */
  getApproximateSize(): Promise<number>;

  /**
   * Check if the log needs checkpointing based on configured thresholds.
   *
   * @returns true if checkpoint is recommended
   */
  needsCheckpoint(): Promise<boolean>;

  /**
   * Close the log and release resources.
   */
  close(): Promise<void>;
}

// ============================================================================
// Utility Functions
// ============================================================================

/**
 * Calculate SHA-256 checksum for a log entry payload
 *
 * @param payload - The payload to checksum
 * @returns Hex-encoded SHA-256 checksum
 */
export async function calculateChecksum(payload: LogPayload): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(JSON.stringify(payload));
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Verify a log entry's checksum
 *
 * @param entry - The entry to verify
 * @returns true if checksum is valid
 */
export async function verifyChecksum(entry: LogEntry): Promise<boolean> {
  const calculated = await calculateChecksum(entry.payload);
  return calculated === entry.checksum;
}

/**
 * Create a log entry with auto-generated checksum
 *
 * @param params - Entry parameters (excluding checksum)
 * @returns Complete log entry with checksum
 */
export async function createLogEntry(params: Omit<LogEntry, 'checksum'>): Promise<LogEntry> {
  const checksum = await calculateChecksum(params.payload);
  return {
    ...params,
    checksum,
  };
}

/**
 * Default JSON serializer for log entries
 */
export const defaultSerializer: LogSerializer = {
  serialize(entry: LogEntry): Uint8Array {
    const json = JSON.stringify(entry);
    return new TextEncoder().encode(json);
  },

  deserialize(data: Uint8Array): LogEntry {
    const json = new TextDecoder().decode(data);
    return JSON.parse(json);
  },
};
