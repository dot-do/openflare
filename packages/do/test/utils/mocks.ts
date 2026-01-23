/**
 * Shared mock utilities for @openflare/do tests
 *
 * This module consolidates common mock factories used across test files
 * to ensure consistency and reduce code duplication.
 */

import { vi } from 'vitest';
import type { IcebergAdapter, IcebergSnapshot } from '../../src/iceberg/index.js';
import type { R2Bucket, R2Object, R2ObjectBody } from '@cloudflare/workers-types';

// ============================================================================
// IcebergAdapter Mock
// ============================================================================

export interface MockIcebergAdapterOptions {
  latestSnapshot?: IcebergSnapshot | null;
  snapshots?: IcebergSnapshot[];
  snapshotData?: Uint8Array;
}

/**
 * Creates a mock IcebergAdapter for testing DO state persistence.
 *
 * @example
 * ```typescript
 * const mockIceberg = createMockIcebergAdapter();
 * const state = new StatelessDOState({
 *   id: 'test-do-id',
 *   iceberg: mockIceberg,
 * });
 * ```
 */
export function createMockIcebergAdapter(
  options: MockIcebergAdapterOptions = {}
): IcebergAdapter {
  const {
    latestSnapshot = null,
    snapshots = [],
    snapshotData = new Uint8Array(),
  } = options;

  return {
    getLatestSnapshot: vi.fn().mockResolvedValue(latestSnapshot),
    getSnapshot: vi.fn().mockResolvedValue(null),
    listSnapshots: vi.fn().mockResolvedValue(snapshots),
    createSnapshot: vi.fn().mockResolvedValue({
      sequenceNumber: 1,
      snapshotId: 'test-snapshot-id',
      timestamp: new Date(),
      manifests: [],
      summary: { operation: 'append', addedDataFiles: 0, addedRecords: 0 },
    }),
    loadSnapshotData: vi.fn().mockResolvedValue(snapshotData),
    pruneSnapshots: vi.fn().mockResolvedValue(0),
  } as unknown as IcebergAdapter;
}

// ============================================================================
// Lock Service Mock
// ============================================================================

export interface MockLockServiceOptions {
  tryAcquireLockResult?: number | null;
  releaseLockResult?: boolean;
  currentHolder?: string | null;
  fencingToken?: number;
}

/**
 * Creates a mock distributed lock service for testing FencingManager.
 *
 * @example
 * ```typescript
 * const mockLockService = createMockLockService({
 *   tryAcquireLockResult: 42,
 *   fencingToken: 42,
 * });
 *
 * const manager = new FencingManager({
 *   ...config,
 *   distributedLockService: mockLockService,
 * });
 * ```
 */
export function createMockLockService(options: MockLockServiceOptions = {}) {
  const {
    tryAcquireLockResult = 1,
    releaseLockResult = true,
    currentHolder = null,
    fencingToken = 1,
  } = options;

  return {
    tryAcquireLock: vi.fn().mockResolvedValue(tryAcquireLockResult),
    releaseLock: vi.fn().mockResolvedValue(releaseLockResult),
    getCurrentHolder: vi.fn().mockReturnValue(currentHolder),
    getFencingToken: vi.fn().mockReturnValue(fencingToken),
  };
}

// ============================================================================
// R2 Bucket Mock
// ============================================================================

export interface MockR2Bucket extends R2Bucket {
  _objects: Map<string, Uint8Array>;
  _putCount: number;
  _getCount: number;
}

/**
 * Creates a mock R2Bucket for testing R2-based storage operations.
 *
 * The mock tracks operations via `_putCount` and `_getCount` properties,
 * and stores data in `_objects` Map for inspection.
 *
 * @example
 * ```typescript
 * const bucket = createMockR2Bucket();
 * const log = new R2TransactionLog({
 *   doId: 'test-do',
 *   bucket,
 * });
 *
 * // After operations, inspect:
 * console.log(bucket._putCount); // number of put operations
 * console.log(bucket._objects.size); // number of stored objects
 * ```
 */
export function createMockR2Bucket(): MockR2Bucket {
  const objects = new Map<string, Uint8Array>();
  let putCount = 0;
  let getCount = 0;

  const bucket = {
    _objects: objects,
    _putCount: 0,
    _getCount: 0,

    async put(
      key: string,
      data: ArrayBuffer | ArrayBufferView | string | Blob | ReadableStream
    ): Promise<R2Object> {
      putCount++;
      bucket._putCount = putCount;

      if (typeof data === 'string') {
        objects.set(key, new TextEncoder().encode(data));
      } else if (data instanceof Uint8Array) {
        objects.set(key, data);
      } else if (data instanceof ArrayBuffer) {
        objects.set(key, new Uint8Array(data));
      }

      return {
        key,
        size: objects.get(key)?.length ?? 0,
        etag: 'test-etag',
        httpEtag: '"test-etag"',
        version: 'v1',
        uploaded: new Date(),
        httpMetadata: {},
        customMetadata: {},
        checksums: {},
        storageClass: 'Standard',
      } as R2Object;
    },

    async get(key: string): Promise<R2ObjectBody | null> {
      getCount++;
      bucket._getCount = getCount;

      const data = objects.get(key);
      if (!data) return null;

      return {
        key,
        size: data.length,
        etag: 'test-etag',
        httpEtag: '"test-etag"',
        version: 'v1',
        uploaded: new Date(),
        httpMetadata: {},
        customMetadata: {},
        checksums: {},
        storageClass: 'Standard',
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(data);
            controller.close();
          },
        }),
        bodyUsed: false,
        arrayBuffer: async () =>
          data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
        text: async () => new TextDecoder().decode(data),
        json: async () => JSON.parse(new TextDecoder().decode(data)),
        blob: async () => new Blob([data]),
      } as R2ObjectBody;
    },

    async delete(key: string | string[]): Promise<void> {
      if (Array.isArray(key)) {
        for (const k of key) {
          objects.delete(k);
        }
      } else {
        objects.delete(key);
      }
    },

    async list(): Promise<any> {
      return {
        objects: Array.from(objects.keys()).map((key) => ({
          key,
          size: objects.get(key)?.length ?? 0,
        })),
        truncated: false,
      };
    },

    async head(key: string): Promise<R2Object | null> {
      const data = objects.get(key);
      if (!data) return null;

      return {
        key,
        size: data.length,
        etag: 'test-etag',
        httpEtag: '"test-etag"',
        version: 'v1',
        uploaded: new Date(),
        httpMetadata: {},
        customMetadata: {},
        checksums: {},
        storageClass: 'Standard',
      } as R2Object;
    },

    createMultipartUpload: vi.fn(),
    resumeMultipartUpload: vi.fn(),
  };

  return bucket as unknown as MockR2Bucket;
}

// ============================================================================
// WAL Storage Mock
// ============================================================================

export interface WALEntry {
  sequenceNumber: number;
  timestamp: number;
  operation: string;
  key?: string;
  value?: unknown;
  checksum?: string;
}

export interface MockWALStorage {
  entries: WALEntry[];
  append(entry: WALEntry): Promise<void>;
  read(): Promise<WALEntry[]>;
  clear(): Promise<void>;
  getLastSequenceNumber(): Promise<number>;
  flush?: () => Promise<void>;
}

/**
 * Creates a mock WAL storage backend for testing write-ahead log functionality.
 *
 * @example
 * ```typescript
 * const mockWALStorage = createMockWALStorage();
 * const state = new StatelessDOState({
 *   id: 'test-wal-do',
 *   iceberg: mockIceberg,
 *   transactionLog: {
 *     enabled: true,
 *     storage: mockWALStorage,
 *   },
 * });
 * ```
 */
export function createMockWALStorage(): MockWALStorage {
  const entries: WALEntry[] = [];

  return {
    entries,
    async append(entry: WALEntry) {
      entries.push(entry);
    },
    async read() {
      return [...entries];
    },
    async clear() {
      entries.length = 0;
    },
    async getLastSequenceNumber() {
      return entries.length > 0 ? entries[entries.length - 1].sequenceNumber : 0;
    },
  };
}

// ============================================================================
// SQLite Connection Mock
// ============================================================================

export interface SqliteConnection {
  exec(query: string, ...params: unknown[]): { toArray: () => unknown[] };
}

/**
 * Creates a mock SQLite connection for testing IcebergStateAdapter.
 *
 * @param tables - Initial table data as a record of table name to array of rows
 *
 * @example
 * ```typescript
 * const sql = createMockSql({
 *   things: [{ id: '1', name: 'Test Thing' }],
 *   relationships: [],
 *   actions: [],
 *   events: [],
 * });
 * const adapter = new IcebergStateAdapter(sql);
 * ```
 */
export function createMockSql(
  tables: Record<string, unknown[]> = {}
): SqliteConnection {
  const mockTables = { ...tables };

  return {
    exec(query: string, ...params: unknown[]) {
      // Handle SELECT queries
      if (query.startsWith('SELECT')) {
        const match = query.match(/FROM\s+(\w+)/i);
        const tableName = match?.[1] || '';
        return { toArray: () => mockTables[tableName] || [] };
      }

      // Handle DELETE queries
      if (query.startsWith('DELETE')) {
        const match = query.match(/FROM\s+(\w+)/i);
        const tableName = match?.[1] || '';
        mockTables[tableName] = [];
        return { toArray: () => [] };
      }

      // Handle INSERT queries
      if (query.startsWith('INSERT')) {
        const match = query.match(/INTO\s+(\w+)/i);
        const tableName = match?.[1] || '';
        if (!mockTables[tableName]) mockTables[tableName] = [];

        // Extract column names and create object from params
        const columnsMatch = query.match(/\(([^)]+)\)\s+VALUES/i);
        if (columnsMatch) {
          const columns = columnsMatch[1].split(',').map((c) => c.trim());
          const row: Record<string, unknown> = {};
          columns.forEach((col, i) => {
            row[col] = params[i];
          });
          mockTables[tableName].push(row);
        }
        return { toArray: () => [] };
      }

      // Handle transaction commands
      if (
        query === 'BEGIN TRANSACTION' ||
        query === 'COMMIT' ||
        query === 'ROLLBACK'
      ) {
        return { toArray: () => [] };
      }

      return { toArray: () => [] };
    },
  };
}

// ============================================================================
// Helper for creating test StatelessDOState instances
// ============================================================================

import { StatelessDOState, type StatelessDOStateOptions } from '../../src/state/index.js';

export interface CreateTestStateOptions extends Partial<StatelessDOStateOptions> {
  id?: string;
  autoLoad?: boolean;
}

/**
 * Creates a StatelessDOState instance configured for testing.
 *
 * By default, creates a mock IcebergAdapter and loads from Iceberg.
 *
 * @example
 * ```typescript
 * const state = await createTestState();
 * await state.storage.put('key', 'value');
 * ```
 */
export async function createTestState(
  options: CreateTestStateOptions = {}
): Promise<StatelessDOState> {
  const {
    id = 'test-do-id',
    autoLoad = true,
    iceberg,
    ...restOptions
  } = options;

  const state = new StatelessDOState({
    id,
    iceberg: iceberg ?? createMockIcebergAdapter(),
    ...restOptions,
  });

  if (autoLoad) {
    await state.loadFromIceberg();
  }

  return state;
}
