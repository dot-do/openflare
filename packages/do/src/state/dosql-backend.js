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
// Import optimized serialization utilities
import { serialize, deserialize } from './serialization.js';
// Import shared MinimalSQLEngine with FK constraint support
import { MinimalSQLEngine } from './minimal-sql-engine.js';
// Import FSX backends and utilities
import { SnapshotManager, buildManifest, MemoryFSXBackend, createDOBackend, } from 'dosql/fsx';
/**
 * Create a persistence adapter using dosql's FSX backends
 */
export function createDoSQLPersistenceAdapter(storage) {
    const snapshotManager = new SnapshotManager(storage);
    return {
        async loadLatestSnapshot(doId) {
            const snapshot = await snapshotManager.getLatestSnapshot(doId);
            if (!snapshot)
                return null;
            // Load the KV data from the snapshot manifest
            const kvData = new Map();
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
        async saveSnapshot(doId, data) {
            // Build manifest entries for all KV pairs
            const entries = [];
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
/**
 * DoSQL-based storage implementation using a lightweight in-memory KV store
 * and MinimalSQLEngine for SQL compatibility.
 *
 * Implements the DurableObjectStorage interface to allow proper type compatibility
 * without unsafe type assertions.
 */
export class DoSQLStorage {
    _kvStore = new Map();
    _sqlEngine = new MinimalSQLEngine();
    _fsxBackend;
    _persistence;
    _options;
    _alarm = null;
    _loaded = false;
    _changeCount = 0;
    _inTransaction = false;
    _transactionRollback = false;
    constructor(options) {
        this._options = options;
        // Use provided FSX backend or create in-memory one
        this._fsxBackend = options.fsxBackend ?? new MemoryFSXBackend();
        this._persistence = createDoSQLPersistenceAdapter(this._fsxBackend);
    }
    /**
     * Load state from the persistence layer
     */
    async load() {
        if (this._loaded)
            return;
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
    async save() {
        await this._persistence.saveSnapshot(this._options.id, this._kvStore);
    }
    async get(keyOrKeys, _options) {
        if (Array.isArray(keyOrKeys)) {
            const result = new Map();
            for (const key of keyOrKeys) {
                const value = this._kvStore.get(key);
                if (value !== undefined) {
                    result.set(key, deserialize(value));
                }
            }
            return result;
        }
        else {
            const value = this._kvStore.get(keyOrKeys);
            if (value !== undefined) {
                return deserialize(value);
            }
            return undefined;
        }
    }
    async put(keyOrEntries, valueOrOptions, _options) {
        this._changeCount++;
        if (typeof keyOrEntries === 'string') {
            const serialized = serialize(valueOrOptions);
            this._kvStore.set(keyOrEntries, serialized);
        }
        else {
            const entries = keyOrEntries instanceof Map
                ? Array.from(keyOrEntries.entries())
                : Object.entries(keyOrEntries);
            for (const [key, value] of entries) {
                const serialized = serialize(value);
                this._kvStore.set(key, serialized);
            }
        }
    }
    async delete(keyOrKeys, _options) {
        this._changeCount++;
        if (Array.isArray(keyOrKeys)) {
            let count = 0;
            for (const key of keyOrKeys) {
                if (this._kvStore.delete(key)) {
                    count++;
                }
            }
            return count;
        }
        else {
            return this._kvStore.delete(keyOrKeys);
        }
    }
    async deleteAll(_options) {
        this._changeCount++;
        this._kvStore.clear();
    }
    async list(options) {
        const result = new Map();
        // Get all keys and sort them
        let keys = Array.from(this._kvStore.keys()).sort();
        // Apply prefix filter
        if (options?.prefix) {
            keys = keys.filter(k => k.startsWith(options.prefix));
        }
        // Apply start filter
        if (options?.start) {
            keys = keys.filter(k => k >= options.start);
        }
        // Apply startAfter filter
        if (options?.startAfter) {
            keys = keys.filter(k => k > options.startAfter);
        }
        // Apply end filter
        if (options?.end) {
            keys = keys.filter(k => k < options.end);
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
                result.set(key, deserialize(value));
            }
        }
        return result;
    }
    async transaction(closureOrOptions, maybeClosure) {
        const closure = typeof closureOrOptions === 'function'
            ? closureOrOptions
            : maybeClosure;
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
        }
        catch (error) {
            this._kvStore.clear();
            for (const [k, v] of snapshot) {
                this._kvStore.set(k, v);
            }
            throw error;
        }
        finally {
            this._inTransaction = false;
            this._transactionRollback = false;
        }
    }
    markRollback() {
        this._transactionRollback = true;
    }
    // ============================================================================
    // Alarm Methods
    // ============================================================================
    async getAlarm(_options) {
        return this._alarm;
    }
    async setAlarm(scheduledTime, _options) {
        this._alarm = scheduledTime instanceof Date
            ? scheduledTime.getTime()
            : scheduledTime;
    }
    async deleteAlarm(_options) {
        this._alarm = null;
    }
    async sync() {
        // No-op: writes are synchronous
    }
    // ============================================================================
    // SQL API
    // ============================================================================
    get sql() {
        return new DoSQLSqlStorage(this._sqlEngine);
    }
    // ============================================================================
    // Synchronous KV API (DurableObjectStorage interface requirement)
    // ============================================================================
    get kv() {
        return new DoSQLSyncKvStorage(this._kvStore);
    }
    // ============================================================================
    // Synchronous Transaction API (DurableObjectStorage interface requirement)
    // ============================================================================
    transactionSync(closure) {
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
        }
        catch (error) {
            this._kvStore.clear();
            for (const [k, v] of snapshot) {
                this._kvStore.set(k, v);
            }
            throw error;
        }
        finally {
            this._inTransaction = false;
            this._transactionRollback = false;
        }
    }
    // ============================================================================
    // Bookmark API (DurableObjectStorage interface requirement)
    // These are stubs - bookmarks are not supported in this implementation
    // ============================================================================
    async getCurrentBookmark() {
        // Return a synthetic bookmark based on current time
        return `bookmark:${Date.now()}`;
    }
    async getBookmarkForTime(timestamp) {
        const ts = timestamp instanceof Date ? timestamp.getTime() : timestamp;
        return `bookmark:${ts}`;
    }
    async onNextSessionRestoreBookmark(bookmark) {
        // Bookmarks are not supported in stateless mode - return the same bookmark
        return bookmark;
    }
}
/**
 * DoSQL implementation of SqlStorageCursor that wraps query results
 */
class DoSQLSqlStorageCursor {
    _results;
    _index = 0;
    columnNames;
    _rowsRead = 0;
    _rowsWritten;
    constructor(results, columnNames, rowsWritten = 0) {
        this._results = results;
        this.columnNames = columnNames;
        this._rowsWritten = rowsWritten;
    }
    next() {
        if (this._index < this._results.length) {
            this._rowsRead++;
            return { done: false, value: this._results[this._index++] };
        }
        return { done: true };
    }
    toArray() {
        const remaining = this._results.slice(this._index);
        this._rowsRead += remaining.length;
        this._index = this._results.length;
        return remaining;
    }
    one() {
        if (this._index < this._results.length) {
            this._rowsRead++;
            return this._results[this._index++];
        }
        throw new Error('Query returned no results');
    }
    *raw() {
        while (this._index < this._results.length) {
            const row = this._results[this._index++];
            this._rowsRead++;
            // Map record values to array based on column order
            // The type assertion here is necessary because TypeScript cannot verify
            // that the mapped array matches the user-specified tuple type U
            const values = this.columnNames.map(col => row[col]);
            yield values;
        }
    }
    get rowsRead() {
        return this._rowsRead;
    }
    get rowsWritten() {
        return this._rowsWritten;
    }
    /**
     * Alias for rowsWritten - provided for backward compatibility with tests
     * that expect a `.changes` property on the result.
     */
    get changes() {
        return this._rowsWritten;
    }
    /**
     * Alias for toArray() - provided for backward compatibility with tests
     * that expect a `.results` property on the result.
     */
    get results() {
        // Return all results without consuming the iterator
        return [...this._results];
    }
    [Symbol.iterator]() {
        const self = this;
        return {
            [Symbol.iterator]() { return this; },
            next() {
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
class DoSQLSqlStorage {
    _engine;
    constructor(engine) {
        this._engine = engine;
    }
    exec(query, ...bindings) {
        const result = this._engine.exec(query, bindings);
        const columnNames = result.rows.length > 0 ? Object.keys(result.rows[0]) : [];
        return new DoSQLSqlStorageCursor(result.rows, columnNames, result.changes);
    }
    get databaseSize() {
        // Not tracked in our minimal implementation
        return 0;
    }
    // These are exposed as static class references in Cloudflare's implementation
    // We provide placeholder implementations that throw if used
    get Cursor() {
        throw new Error('SqlStorageCursor class reference not available in DoSQL implementation');
    }
    get Statement() {
        throw new Error('SqlStorageStatement class reference not available in DoSQL implementation');
    }
}
/**
 * DoSQL implementation of SyncKvStorage interface
 */
class DoSQLSyncKvStorage {
    _kvStore;
    constructor(kvStore) {
        this._kvStore = kvStore;
    }
    get(key) {
        const value = this._kvStore.get(key);
        if (value !== undefined) {
            return deserialize(value);
        }
        return undefined;
    }
    *list(options) {
        let keys = Array.from(this._kvStore.keys()).sort();
        if (options?.prefix) {
            keys = keys.filter(k => k.startsWith(options.prefix));
        }
        if (options?.start) {
            keys = keys.filter(k => k >= options.start);
        }
        if (options?.startAfter) {
            keys = keys.filter(k => k > options.startAfter);
        }
        if (options?.end) {
            keys = keys.filter(k => k < options.end);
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
                yield [key, deserialize(value)];
            }
        }
    }
    put(key, value) {
        const serialized = serialize(value);
        this._kvStore.set(key, serialized);
    }
    delete(key) {
        return this._kvStore.delete(key);
    }
}
// ============================================================================
// Transaction Wrapper
// ============================================================================
/**
 * DoSQL implementation of DurableObjectTransaction interface
 */
class DoSQLTransaction {
    _storage;
    constructor(storage) {
        this._storage = storage;
    }
    async get(keyOrKeys) {
        if (Array.isArray(keyOrKeys)) {
            return this._storage.get(keyOrKeys);
        }
        return this._storage.get(keyOrKeys);
    }
    async put(keyOrEntries, value) {
        if (typeof keyOrEntries === 'string') {
            return this._storage.put(keyOrEntries, value);
        }
        return this._storage.put(keyOrEntries);
    }
    async delete(keyOrKeys) {
        if (Array.isArray(keyOrKeys)) {
            return this._storage.delete(keyOrKeys);
        }
        return this._storage.delete(keyOrKeys);
    }
    async list(options) {
        return this._storage.list(options);
    }
    /**
     * Delete all keys from storage within the transaction
     * Note: This method is not part of the official DurableObjectTransaction interface
     * but is provided for convenience and test compatibility.
     */
    async deleteAll() {
        return this._storage.deleteAll();
    }
    rollback() {
        this._storage.markRollback();
    }
    async getAlarm() {
        return this._storage.getAlarm();
    }
    async setAlarm(scheduledTime) {
        return this._storage.setAlarm(scheduledTime);
    }
    async deleteAlarm() {
        return this._storage.deleteAlarm();
    }
}
// ============================================================================
// Factory Functions
// ============================================================================
/**
 * Create a DoSQL storage backend
 */
export function createDoSQLStorage(options) {
    return new DoSQLStorage(options);
}
/**
 * Create a DoSQL storage backend with DO storage FSX backend
 */
export function createDoSQLStorageWithDO(doId, doStorage) {
    const fsxBackend = createDOBackend(doStorage);
    return new DoSQLStorage({
        id: doId,
        fsxBackend,
    });
}
// Re-export utilities for backwards compatibility
export { serialize, deserialize };
export { MinimalSQLEngine };
//# sourceMappingURL=dosql-backend.js.map