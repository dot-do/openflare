/**
 * DoSQL Storage Backend - Implements DurableObjectStorage using dosql
 *
 * Replaces sql.js with a lightweight in-memory key-value store with:
 * - No WASM overhead (sql.js is ~600KB)
 * - Native FSX backends for DO storage and R2
 * - SnapshotManager for Iceberg-compatible persistence
 *
 * @module @openflare/do/state/dosql-backend
 */

import type { DurableObjectStorage, DurableObjectId, SqlStorage, SqlStorageCursor, SqlStorageStatement, SqlStorageValue, SyncKvStorage, SyncKvListOptions, DurableObjectTransaction, DurableObjectGetOptions, DurableObjectPutOptions, DurableObjectGetAlarmOptions, DurableObjectSetAlarmOptions } from '@cloudflare/workers-types';
// Import optimized serialization utilities
import { serialize, deserialize } from './serialization.js';
// Import shared MinimalSQLEngine with FK constraint support
import { MinimalSQLEngine } from './minimal-sql-engine.js';
// Import FSX backends and utilities
import {
  SnapshotManager,
  buildManifest,
  MemoryFSXBackend,
  createDOBackend,
  type FSXBackend,
  type ManifestEntry,
  type DurableObjectStorageLike,
} from 'dosql/fsx';

// ============================================================================
// DoSQL Persistence Adapter
// ============================================================================

/**
 * Adapter that bridges DoSQL's SnapshotManager with IcebergAdapter interface
 */
export interface DoSQLPersistenceAdapter {
  /** Load the latest snapshot and return the KV data */
  loadLatestSnapshot(doId: string): Promise<Map<string, string> | null>;

  /** Save current KV data as a new snapshot */
  saveSnapshot(doId: string, data: Map<string, string>): Promise<void>;
}

/**
 * Create a persistence adapter using dosql's FSX backends
 */
export function createDoSQLPersistenceAdapter(
  storage: FSXBackend
): DoSQLPersistenceAdapter {
  const snapshotManager = new SnapshotManager(storage);

  return {
    async loadLatestSnapshot(doId: string): Promise<Map<string, string> | null> {
      const snapshot = await snapshotManager.getLatestSnapshot(doId);
      if (!snapshot) return null;

      // Load the KV data from the snapshot manifest
      const kvData = new Map<string, string>();

      for (const entry of snapshot.manifest.entries) {
        // Each entry represents a KV path: kv/{key} -> value
        if (entry.path.startsWith('kv/')) {
          const key = entry.path.slice(3); // Remove 'kv/' prefix
          const data = await storage.read(entry.path);
          if (data) {
            kvData.set(key, new TextDecoder().decode(data));
          }
        }
      }

      return kvData;
    },

    async saveSnapshot(doId: string, data: Map<string, string>): Promise<void> {
      // Build manifest entries for all KV pairs
      const entries: ManifestEntry[] = [];
      const version = Date.now();

      for (const [key, value] of data) {
        const path = `kv/${key}`;
        const encoded = new TextEncoder().encode(value);

        // Write the data to storage
        await storage.write(path, encoded);

        // Create manifest entry
        entries.push({
          path,
          size: encoded.length,
          version,
          hash: '', // Simplified - in production compute hash
        });
      }

      // Create snapshot
      const manifest = buildManifest(entries);
      await snapshotManager.createSnapshot(doId, version, manifest);
    },
  };
}

// ============================================================================
// DoSQL Storage Backend
// ============================================================================

/**
 * Configuration options for DoSQLStorage
 */
export interface DoSQLStorageOptions {
  /** Unique identifier for this DO instance */
  id: string;

  /** FSX backend for persistence (optional - uses MemoryFSXBackend if not provided) */
  fsxBackend?: FSXBackend;

  /** Enable automatic snapshots (default: false) */
  autoSnapshot?: boolean;
}

/**
 * DoSQL-based storage implementation using a lightweight in-memory KV store
 * and MinimalSQLEngine for SQL compatibility.
 *
 * Implements the DurableObjectStorage interface to allow proper type compatibility
 * without unsafe type assertions.
 */
export class DoSQLStorage implements DurableObjectStorage {
  private readonly _kvStore = new Map<string, string>();
  private readonly _sqlEngine = new MinimalSQLEngine();
  private readonly _fsxBackend: FSXBackend;
  private readonly _persistence: DoSQLPersistenceAdapter;
  private readonly _options: DoSQLStorageOptions;
  private _alarm: number | null = null;
  private _loaded: boolean = false;
  private _changeCount: number = 0;
  private _inTransaction: boolean = false;
  private _transactionRollback: boolean = false;

  constructor(options: DoSQLStorageOptions) {
    this._options = options;

    // Use provided FSX backend or create in-memory one
    this._fsxBackend = options.fsxBackend ?? new MemoryFSXBackend();
    this._persistence = createDoSQLPersistenceAdapter(this._fsxBackend);
  }

  /**
   * Load state from the persistence layer
   */
  async load(): Promise<void> {
    if (this._loaded) return;

    const data = await this._persistence.loadLatestSnapshot(this._options.id);
    if (data) {
      // Restore KV data
      for (const [key, value] of data) {
        this._kvStore.set(key, value);
      }
    }

    this._loaded = true;
  }

  /**
   * Save state to the persistence layer
   */
  async save(): Promise<void> {
    await this._persistence.saveSnapshot(this._options.id, this._kvStore);
  }

  // ============================================================================
  // DurableObjectStorage interface methods
  // ============================================================================

  async get<T = unknown>(key: string): Promise<T | undefined>;
  async get<T = unknown>(keys: string[]): Promise<Map<string, T>>;
  async get<T = unknown>(key: string, options: DurableObjectGetOptions): Promise<T | undefined>;
  async get<T = unknown>(keys: string[], options: DurableObjectGetOptions): Promise<Map<string, T>>;
  async get<T = unknown>(
    keyOrKeys: string | string[],
    _options?: DurableObjectGetOptions
  ): Promise<T | undefined | Map<string, T>> {
    if (Array.isArray(keyOrKeys)) {
      const result = new Map<string, T>();
      for (const key of keyOrKeys) {
        const value = this._kvStore.get(key);
        if (value !== undefined) {
          result.set(key, deserialize<T>(value));
        }
      }
      return result;
    } else {
      const value = this._kvStore.get(keyOrKeys);
      if (value !== undefined) {
        return deserialize<T>(value);
      }
      return undefined;
    }
  }

  async put<T>(key: string, value: T): Promise<void>;
  async put<T>(key: string, value: T, options: DurableObjectPutOptions): Promise<void>;
  async put<T>(entries: Map<string, T>): Promise<void>;
  async put<T>(entries: Map<string, T>, options: DurableObjectPutOptions): Promise<void>;
  async put(entries: Record<string, unknown>): Promise<void>;
  async put<T>(
    keyOrEntries: string | Map<string, T> | Record<string, unknown>,
    valueOrOptions?: T | DurableObjectPutOptions,
    _options?: DurableObjectPutOptions
  ): Promise<void> {
    this._changeCount++;

    if (typeof keyOrEntries === 'string') {
      const serialized = serialize(valueOrOptions);
      this._kvStore.set(keyOrEntries, serialized);
    } else {
      const entries = keyOrEntries instanceof Map
        ? Array.from(keyOrEntries.entries())
        : Object.entries(keyOrEntries);

      for (const [key, value] of entries) {
        const serialized = serialize(value);
        this._kvStore.set(key, serialized);
      }
    }
  }

  async delete(key: string): Promise<boolean>;
  async delete(key: string, options: DurableObjectPutOptions): Promise<boolean>;
  async delete(keys: string[]): Promise<number>;
  async delete(keys: string[], options: DurableObjectPutOptions): Promise<number>;
  async delete(
    keyOrKeys: string | string[],
    _options?: DurableObjectPutOptions
  ): Promise<boolean | number> {
    this._changeCount++;

    if (Array.isArray(keyOrKeys)) {
      let count = 0;
      for (const key of keyOrKeys) {
        if (this._kvStore.delete(key)) {
          count++;
        }
      }
      return count;
    } else {
      return this._kvStore.delete(keyOrKeys);
    }
  }

  async deleteAll(_options?: DurableObjectPutOptions): Promise<void> {
    this._changeCount++;
    this._kvStore.clear();
  }

  async list<T = unknown>(options?: {
    start?: string;
    startAfter?: string;
    end?: string;
    prefix?: string;
    reverse?: boolean;
    limit?: number;
    allowConcurrency?: boolean;
    noCache?: boolean;
  }): Promise<Map<string, T>> {
    const result = new Map<string, T>();

    // Get all keys and sort them
    let keys = Array.from(this._kvStore.keys()).sort();

    // Apply prefix filter
    if (options?.prefix) {
      keys = keys.filter(k => k.startsWith(options.prefix!));
    }

    // Apply start filter
    if (options?.start) {
      keys = keys.filter(k => k >= options.start!);
    }

    // Apply startAfter filter
    if (options?.startAfter) {
      keys = keys.filter(k => k > options.startAfter!);
    }

    // Apply end filter
    if (options?.end) {
      keys = keys.filter(k => k < options.end!);
    }

    // Apply reverse
    if (options?.reverse) {
      keys = keys.reverse();
    }

    // Apply limit
    if (options?.limit !== undefined) {
      keys = keys.slice(0, options.limit);
    }

    // Build result map
    for (const key of keys) {
      const value = this._kvStore.get(key);
      if (value !== undefined) {
        result.set(key, deserialize<T>(value));
      }
    }

    return result;
  }

  async transaction<T>(closure: (txn: DurableObjectTransaction) => Promise<T>): Promise<T>;
  async transaction<T>(options: DurableObjectPutOptions, closure: (txn: DurableObjectTransaction) => Promise<T>): Promise<T>;
  async transaction<T>(
    closureOrOptions: ((txn: DurableObjectTransaction) => Promise<T>) | DurableObjectPutOptions,
    maybeClosure?: (txn: DurableObjectTransaction) => Promise<T>
  ): Promise<T> {
    const closure = typeof closureOrOptions === 'function'
      ? closureOrOptions as (txn: DurableObjectTransaction) => Promise<T>
      : maybeClosure!;

    // Take a snapshot of current KV data for rollback
    const snapshot = new Map(this._kvStore);

    this._inTransaction = true;
    this._transactionRollback = false;

    const txn = new DoSQLTransaction(this);

    try {
      const txnResult = await closure(txn);
      if (this._transactionRollback) {
        this._kvStore.clear();
        for (const [k, v] of snapshot) {
          this._kvStore.set(k, v);
        }
        throw new Error('Transaction rolled back');
      }
      return txnResult;
    } catch (error) {
      this._kvStore.clear();
      for (const [k, v] of snapshot) {
        this._kvStore.set(k, v);
      }
      throw error;
    } finally {
      this._inTransaction = false;
      this._transactionRollback = false;
    }
  }

  markRollback(): void {
    this._transactionRollback = true;
  }

  // ============================================================================
  // Alarm Methods
  // ============================================================================

  async getAlarm(_options?: DurableObjectGetAlarmOptions): Promise<number | null> {
    return this._alarm;
  }

  async setAlarm(scheduledTime: number | Date, _options?: DurableObjectSetAlarmOptions): Promise<void> {
    this._alarm = scheduledTime instanceof Date
      ? scheduledTime.getTime()
      : scheduledTime;
  }

  async deleteAlarm(_options?: DurableObjectSetAlarmOptions): Promise<void> {
    this._alarm = null;
  }

  async sync(): Promise<void> {
    // No-op: writes are synchronous
  }

  // ============================================================================
  // SQL API
  // ============================================================================

  get sql(): SqlStorage {
    return new DoSQLSqlStorage(this._sqlEngine);
  }

  // ============================================================================
  // Synchronous KV API (DurableObjectStorage interface requirement)
  // ============================================================================

  get kv(): SyncKvStorage {
    return new DoSQLSyncKvStorage(this._kvStore);
  }

  // ============================================================================
  // Synchronous Transaction API (DurableObjectStorage interface requirement)
  // ============================================================================

  transactionSync<T>(closure: () => T): T {
    // Take a snapshot of current KV data for rollback
    const snapshot = new Map(this._kvStore);

    this._inTransaction = true;
    this._transactionRollback = false;

    try {
      const result = closure();
      if (this._transactionRollback) {
        this._kvStore.clear();
        for (const [k, v] of snapshot) {
          this._kvStore.set(k, v);
        }
        throw new Error('Transaction rolled back');
      }
      return result;
    } catch (error) {
      this._kvStore.clear();
      for (const [k, v] of snapshot) {
        this._kvStore.set(k, v);
      }
      throw error;
    } finally {
      this._inTransaction = false;
      this._transactionRollback = false;
    }
  }

  // ============================================================================
  // Bookmark API (DurableObjectStorage interface requirement)
  // These are stubs - bookmarks are not supported in this implementation
  // ============================================================================

  async getCurrentBookmark(): Promise<string> {
    // Return a synthetic bookmark based on current time
    return `bookmark:${Date.now()}`;
  }

  async getBookmarkForTime(timestamp: number | Date): Promise<string> {
    const ts = timestamp instanceof Date ? timestamp.getTime() : timestamp;
    return `bookmark:${ts}`;
  }

  async onNextSessionRestoreBookmark(bookmark: string): Promise<string> {
    // Bookmarks are not supported in stateless mode - return the same bookmark
    return bookmark;
  }
}

// ============================================================================
// SQL Storage Interface
// ============================================================================

/**
 * Iterator result type for SqlStorageCursor
 */
type SqlCursorIteratorResult<T> =
  | { done?: false; value: T }
  | { done: true; value?: never };

/**
 * DoSQL implementation of SqlStorageCursor that wraps query results
 */
class DoSQLSqlStorageCursor<T extends Record<string, SqlStorageValue>> implements SqlStorageCursor<T> {
  private readonly _results: T[];
  private _index: number = 0;
  readonly columnNames: string[];
  private _rowsRead: number = 0;
  private readonly _rowsWritten: number;

  constructor(results: T[], columnNames: string[], rowsWritten: number = 0) {
    this._results = results;
    this.columnNames = columnNames;
    this._rowsWritten = rowsWritten;
  }

  next(): SqlCursorIteratorResult<T> {
    if (this._index < this._results.length) {
      this._rowsRead++;
      return { done: false, value: this._results[this._index++] };
    }
    return { done: true };
  }

  toArray(): T[] {
    const remaining = this._results.slice(this._index);
    this._rowsRead += remaining.length;
    this._index = this._results.length;
    return remaining;
  }

  one(): T {
    if (this._index < this._results.length) {
      this._rowsRead++;
      return this._results[this._index++];
    }
    throw new Error('Query returned no results');
  }

  *raw<U extends SqlStorageValue[]>(): IterableIterator<U> {
    while (this._index < this._results.length) {
      const row = this._results[this._index++];
      this._rowsRead++;
      // Map record values to array based on column order
      // The type assertion here is necessary because TypeScript cannot verify
      // that the mapped array matches the user-specified tuple type U
      const values = this.columnNames.map(col => row[col] as SqlStorageValue);
      yield values as U;
    }
  }

  get rowsRead(): number {
    return this._rowsRead;
  }

  get rowsWritten(): number {
    return this._rowsWritten;
  }

  /**
   * Alias for rowsWritten - provided for backward compatibility with tests
   * that expect a `.changes` property on the result.
   */
  get changes(): number {
    return this._rowsWritten;
  }

  /**
   * Alias for toArray() - provided for backward compatibility with tests
   * that expect a `.results` property on the result.
   */
  get results(): T[] {
    // Return all results without consuming the iterator
    return [...this._results];
  }

  [Symbol.iterator](): IterableIterator<T> {
    const self = this;
    return {
      [Symbol.iterator]() { return this; },
      next(): IteratorResult<T> {
        const result = self.next();
        if (result.done) {
          return { done: true, value: undefined };
        }
        return { done: false, value: result.value };
      }
    };
  }
}

/**
 * DoSQL implementation of SqlStorage interface
 */
class DoSQLSqlStorage implements SqlStorage {
  private readonly _engine: MinimalSQLEngine;

  constructor(engine: MinimalSQLEngine) {
    this._engine = engine;
  }

  exec<T extends Record<string, SqlStorageValue>>(
    query: string,
    ...bindings: unknown[]
  ): SqlStorageCursor<T> {
    const result = this._engine.exec(query, bindings);
    const columnNames = result.rows.length > 0 ? Object.keys(result.rows[0]) : [];
    return new DoSQLSqlStorageCursor<T>(
      result.rows as T[],
      columnNames,
      result.changes
    );
  }

  get databaseSize(): number {
    // Not tracked in our minimal implementation
    return 0;
  }

  // These are exposed as static class references in Cloudflare's implementation
  // We provide placeholder implementations that throw if used
  get Cursor(): typeof SqlStorageCursor {
    throw new Error('SqlStorageCursor class reference not available in DoSQL implementation');
  }

  get Statement(): typeof SqlStorageStatement {
    throw new Error('SqlStorageStatement class reference not available in DoSQL implementation');
  }
}

/**
 * DoSQL implementation of SyncKvStorage interface
 */
class DoSQLSyncKvStorage implements SyncKvStorage {
  private readonly _kvStore: Map<string, string>;

  constructor(kvStore: Map<string, string>) {
    this._kvStore = kvStore;
  }

  get<T = unknown>(key: string): T | undefined {
    const value = this._kvStore.get(key);
    if (value !== undefined) {
      return deserialize<T>(value);
    }
    return undefined;
  }

  *list<T = unknown>(options?: SyncKvListOptions): Iterable<[string, T]> {
    let keys = Array.from(this._kvStore.keys()).sort();

    if (options?.prefix) {
      keys = keys.filter(k => k.startsWith(options.prefix!));
    }
    if (options?.start) {
      keys = keys.filter(k => k >= options.start!);
    }
    if (options?.startAfter) {
      keys = keys.filter(k => k > options.startAfter!);
    }
    if (options?.end) {
      keys = keys.filter(k => k < options.end!);
    }
    if (options?.reverse) {
      keys = keys.reverse();
    }
    if (options?.limit !== undefined) {
      keys = keys.slice(0, options.limit);
    }

    for (const key of keys) {
      const value = this._kvStore.get(key);
      if (value !== undefined) {
        yield [key, deserialize<T>(value)];
      }
    }
  }

  put<T>(key: string, value: T): void {
    const serialized = serialize(value);
    this._kvStore.set(key, serialized);
  }

  delete(key: string): boolean {
    return this._kvStore.delete(key);
  }
}

// ============================================================================
// Transaction Wrapper
// ============================================================================

/**
 * DoSQL implementation of DurableObjectTransaction interface
 */
class DoSQLTransaction implements DurableObjectTransaction {
  private readonly _storage: DoSQLStorage;

  constructor(storage: DoSQLStorage) {
    this._storage = storage;
  }

  async get<T = unknown>(key: string): Promise<T | undefined>;
  async get<T = unknown>(keys: string[]): Promise<Map<string, T>>;
  async get<T = unknown>(keyOrKeys: string | string[]): Promise<T | undefined | Map<string, T>> {
    if (Array.isArray(keyOrKeys)) {
      return this._storage.get<T>(keyOrKeys);
    }
    return this._storage.get<T>(keyOrKeys);
  }

  async put<T>(key: string, value: T): Promise<void>;
  async put<T>(entries: Record<string, T>): Promise<void>;
  async put<T>(keyOrEntries: string | Record<string, T>, value?: T): Promise<void> {
    if (typeof keyOrEntries === 'string') {
      return this._storage.put(keyOrEntries, value!);
    }
    return this._storage.put(keyOrEntries);
  }

  async delete(key: string): Promise<boolean>;
  async delete(keys: string[]): Promise<number>;
  async delete(keyOrKeys: string | string[]): Promise<boolean | number> {
    if (Array.isArray(keyOrKeys)) {
      return this._storage.delete(keyOrKeys);
    }
    return this._storage.delete(keyOrKeys);
  }

  async list<T = unknown>(options?: {
    start?: string;
    startAfter?: string;
    end?: string;
    prefix?: string;
    reverse?: boolean;
    limit?: number;
  }): Promise<Map<string, T>> {
    return this._storage.list<T>(options);
  }

  /**
   * Delete all keys from storage within the transaction
   * Note: This method is not part of the official DurableObjectTransaction interface
   * but is provided for convenience and test compatibility.
   */
  async deleteAll(): Promise<void> {
    return this._storage.deleteAll();
  }

  rollback(): void {
    this._storage.markRollback();
  }

  async getAlarm(): Promise<number | null> {
    return this._storage.getAlarm();
  }

  async setAlarm(scheduledTime: number | Date): Promise<void> {
    return this._storage.setAlarm(scheduledTime);
  }

  async deleteAlarm(): Promise<void> {
    return this._storage.deleteAlarm();
  }
}

// ============================================================================
// Factory Functions
// ============================================================================

/**
 * Create a DoSQL storage backend
 */
export function createDoSQLStorage(options: DoSQLStorageOptions): DoSQLStorage {
  return new DoSQLStorage(options);
}

/**
 * Create a DoSQL storage backend with DO storage FSX backend
 */
export function createDoSQLStorageWithDO(
  doId: string,
  doStorage: DurableObjectStorageLike
): DoSQLStorage {
  const fsxBackend = createDOBackend(doStorage);
  return new DoSQLStorage({
    id: doId,
    fsxBackend,
  });
}

export type { DoSQLTransaction };

// Re-export utilities for backwards compatibility
export { serialize, deserialize };
export { MinimalSQLEngine };
