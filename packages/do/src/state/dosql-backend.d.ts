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
import type { DurableObjectStorage, SqlStorage, SyncKvStorage, DurableObjectTransaction, DurableObjectGetOptions, DurableObjectPutOptions, DurableObjectGetAlarmOptions, DurableObjectSetAlarmOptions } from '@cloudflare/workers-types';
import { serialize, deserialize } from './serialization.js';
import { MinimalSQLEngine } from './minimal-sql-engine.js';
import { type FSXBackend, type DurableObjectStorageLike } from 'dosql/fsx';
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
export declare function createDoSQLPersistenceAdapter(storage: FSXBackend): DoSQLPersistenceAdapter;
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
export declare class DoSQLStorage implements DurableObjectStorage {
    private readonly _kvStore;
    private readonly _sqlEngine;
    private readonly _fsxBackend;
    private readonly _persistence;
    private readonly _options;
    private _alarm;
    private _loaded;
    private _changeCount;
    private _inTransaction;
    private _transactionRollback;
    constructor(options: DoSQLStorageOptions);
    /**
     * Load state from the persistence layer
     */
    load(): Promise<void>;
    /**
     * Save state to the persistence layer
     */
    save(): Promise<void>;
    get<T = unknown>(key: string): Promise<T | undefined>;
    get<T = unknown>(keys: string[]): Promise<Map<string, T>>;
    get<T = unknown>(key: string, options: DurableObjectGetOptions): Promise<T | undefined>;
    get<T = unknown>(keys: string[], options: DurableObjectGetOptions): Promise<Map<string, T>>;
    put<T>(key: string, value: T): Promise<void>;
    put<T>(key: string, value: T, options: DurableObjectPutOptions): Promise<void>;
    put<T>(entries: Map<string, T>): Promise<void>;
    put<T>(entries: Map<string, T>, options: DurableObjectPutOptions): Promise<void>;
    put(entries: Record<string, unknown>): Promise<void>;
    delete(key: string): Promise<boolean>;
    delete(key: string, options: DurableObjectPutOptions): Promise<boolean>;
    delete(keys: string[]): Promise<number>;
    delete(keys: string[], options: DurableObjectPutOptions): Promise<number>;
    deleteAll(_options?: DurableObjectPutOptions): Promise<void>;
    list<T = unknown>(options?: {
        start?: string;
        startAfter?: string;
        end?: string;
        prefix?: string;
        reverse?: boolean;
        limit?: number;
        allowConcurrency?: boolean;
        noCache?: boolean;
    }): Promise<Map<string, T>>;
    transaction<T>(closure: (txn: DurableObjectTransaction) => Promise<T>): Promise<T>;
    transaction<T>(options: DurableObjectPutOptions, closure: (txn: DurableObjectTransaction) => Promise<T>): Promise<T>;
    markRollback(): void;
    getAlarm(_options?: DurableObjectGetAlarmOptions): Promise<number | null>;
    setAlarm(scheduledTime: number | Date, _options?: DurableObjectSetAlarmOptions): Promise<void>;
    deleteAlarm(_options?: DurableObjectSetAlarmOptions): Promise<void>;
    sync(): Promise<void>;
    get sql(): SqlStorage;
    get kv(): SyncKvStorage;
    transactionSync<T>(closure: () => T): T;
    getCurrentBookmark(): Promise<string>;
    getBookmarkForTime(timestamp: number | Date): Promise<string>;
    onNextSessionRestoreBookmark(bookmark: string): Promise<string>;
}
/**
 * DoSQL implementation of DurableObjectTransaction interface
 */
declare class DoSQLTransaction implements DurableObjectTransaction {
    private readonly _storage;
    constructor(storage: DoSQLStorage);
    get<T = unknown>(key: string): Promise<T | undefined>;
    get<T = unknown>(keys: string[]): Promise<Map<string, T>>;
    put<T>(key: string, value: T): Promise<void>;
    put<T>(entries: Record<string, T>): Promise<void>;
    delete(key: string): Promise<boolean>;
    delete(keys: string[]): Promise<number>;
    list<T = unknown>(options?: {
        start?: string;
        startAfter?: string;
        end?: string;
        prefix?: string;
        reverse?: boolean;
        limit?: number;
    }): Promise<Map<string, T>>;
    /**
     * Delete all keys from storage within the transaction
     * Note: This method is not part of the official DurableObjectTransaction interface
     * but is provided for convenience and test compatibility.
     */
    deleteAll(): Promise<void>;
    rollback(): void;
    getAlarm(): Promise<number | null>;
    setAlarm(scheduledTime: number | Date): Promise<void>;
    deleteAlarm(): Promise<void>;
}
/**
 * Create a DoSQL storage backend
 */
export declare function createDoSQLStorage(options: DoSQLStorageOptions): DoSQLStorage;
/**
 * Create a DoSQL storage backend with DO storage FSX backend
 */
export declare function createDoSQLStorageWithDO(doId: string, doStorage: DurableObjectStorageLike): DoSQLStorage;
export type { DoSQLTransaction };
export { serialize, deserialize };
export { MinimalSQLEngine };
//# sourceMappingURL=dosql-backend.d.ts.map