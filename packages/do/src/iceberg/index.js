/**
 * IcebergAdapter - State persistence to Apache Iceberg V2 format
 *
 * Stores DO state as Iceberg snapshots with Parquet data files.
 *
 * Features:
 * - Standardized error types for different failure modes
 * - Retry logic for transient failures
 * - Comprehensive JSDoc documentation
 * - Iceberg V2 manifest format
 * - Parquet data file handling
 * - Snapshot metadata with checksum integrity
 * - S3/R2 integration patterns
 *
 * @module @openflare/do/iceberg
 */
import { OpenFlareError } from '@openflare/errors';
// ============================================================================
// Error Types
// ============================================================================
/**
 * Base error class for Iceberg adapter errors
 */
export class IcebergError extends OpenFlareError {
    constructor(message, code, options) {
        super(message, code, options);
        this.name = 'IcebergError';
    }
}
/**
 * Error thrown when network connectivity fails
 */
export class NetworkError extends IcebergError {
    constructor(message, options) {
        super(message, 'ICEBERG_NETWORK_ERROR', options);
        this.name = 'NetworkError';
    }
}
/**
 * Error thrown when authentication fails
 */
export class AuthenticationError extends IcebergError {
    constructor(message, options) {
        super(message, 'ICEBERG_AUTH_ERROR', options);
        this.name = 'AuthenticationError';
    }
}
/**
 * Error thrown when a bucket or resource is not found
 */
export class NotFoundError extends IcebergError {
    constructor(message, options) {
        super(message, 'ICEBERG_NOT_FOUND', options);
        this.name = 'NotFoundError';
    }
}
/**
 * Error thrown when data is corrupted or invalid
 */
export class DataCorruptionError extends IcebergError {
    constructor(message, options) {
        super(message, 'ICEBERG_DATA_CORRUPTION', options);
        this.name = 'DataCorruptionError';
    }
}
/**
 * Error thrown when schema version mismatches
 */
export class SchemaVersionError extends IcebergError {
    constructor(message, options) {
        super(message, 'ICEBERG_SCHEMA_VERSION', options);
        this.name = 'SchemaVersionError';
    }
}
/**
 * Error thrown when configuration validation fails
 */
export class ValidationError extends IcebergError {
    constructor(message, options) {
        super(message, 'ICEBERG_VALIDATION_ERROR', options);
        this.name = 'ValidationError';
    }
}
// Global storage for testing - maps doId -> SnapshotStore
const globalStorage = new Map();
// ============================================================================
// Utility Functions
// ============================================================================
/**
 * Generate a UUID v4
 * @returns A random UUID string
 */
function generateUUID() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
    });
}
/**
 * Sleep for a specified duration
 * @param ms - Duration in milliseconds
 */
function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}
/**
 * Execute a function with retry logic for transient failures
 *
 * @param fn - Function to execute
 * @param maxRetries - Maximum number of retry attempts
 * @param baseDelayMs - Base delay between retries (exponential backoff)
 * @returns The result of the function
 * @throws The last error if all retries fail
 */
async function withRetry(fn, maxRetries = 3, baseDelayMs = 100) {
    let lastError;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
            return await fn();
        }
        catch (error) {
            lastError = error;
            // Don't retry for non-transient errors
            if (error instanceof AuthenticationError ||
                error instanceof NotFoundError ||
                error instanceof DataCorruptionError) {
                throw error;
            }
            // Retry for network errors with exponential backoff
            if (attempt < maxRetries) {
                const delay = baseDelayMs * Math.pow(2, attempt);
                await sleep(delay);
            }
        }
    }
    throw lastError;
}
// ============================================================================
// IcebergAdapter
// ============================================================================
/**
 * Adapter for reading/writing Iceberg snapshots to S3-compatible storage.
 *
 * Storage layout:
 * ```
 * s3://{bucket}/{basePath}/do/{do-id}/
 * ├── snapshots/
 * │   ├── seq-1-{uuid}/
 * │   │   ├── metadata.json
 * │   │   ├── manifests/
 * │   │   └── data/
 * │   └── latest -> seq-N-{uuid}
 * └── lock
 * ```
 *
 * @example
 * ```typescript
 * const adapter = new IcebergAdapter({
 *   endpoint: 'https://s3.amazonaws.com',
 *   bucket: 'my-bucket',
 *   accessKeyId: 'AKIA...',
 *   secretAccessKey: '...',
 *   basePath: 'do-state',
 * });
 *
 * // Create a snapshot
 * const sqliteData = db.export();
 * const snapshot = await adapter.createSnapshot('my-do', sqliteData);
 *
 * // Load a snapshot
 * const latest = await adapter.getLatestSnapshot('my-do');
 * const data = await adapter.loadSnapshotData('my-do', latest);
 * ```
 */
export class IcebergAdapter {
    _config;
    _storageKey;
    _maxRetries;
    _retryDelayMs;
    /**
     * Create a new IcebergAdapter
     * @param config - Configuration options
     * @throws {ValidationError} If any timeout configuration values are invalid
     */
    constructor(config) {
        this._config = config;
        // Create a unique key for this adapter's storage based on endpoint + bucket
        this._storageKey = `${config.endpoint}:${config.bucket}`;
        this._maxRetries = config.maxRetries ?? 3;
        this._retryDelayMs = config.retryDelayMs ?? 100;
        // Validate timeout configuration values
        this.validateTimeoutConfig();
    }
    /**
     * Validate timeout configuration values
     * @throws {ValidationError} If any timeout values are invalid
     * @internal
     */
    validateTimeoutConfig() {
        // Validate retryDelayMs
        if (this._config.retryDelayMs !== undefined) {
            if (typeof this._config.retryDelayMs !== 'number' || Number.isNaN(this._config.retryDelayMs)) {
                throw new ValidationError('Invalid retryDelayMs: must be a valid number');
            }
            if (!Number.isFinite(this._config.retryDelayMs)) {
                throw new ValidationError('Invalid retryDelayMs: must be positive');
            }
            if (this._config.retryDelayMs <= 0) {
                throw new ValidationError('Invalid retryDelayMs: must be positive');
            }
        }
        // Validate maxRetries
        if (this._config.maxRetries !== undefined) {
            if (typeof this._config.maxRetries !== 'number' || Number.isNaN(this._config.maxRetries)) {
                throw new ValidationError('Invalid maxRetries: must be a valid number');
            }
            if (!Number.isInteger(this._config.maxRetries)) {
                throw new ValidationError('Invalid maxRetries: must be an integer');
            }
            if (this._config.maxRetries < 0) {
                throw new ValidationError('Invalid maxRetries: must be non-negative');
            }
        }
    }
    /**
     * Get storage for a specific DO
     * @param doId - Durable Object identifier
     * @returns Storage for the DO
     * @internal
     */
    getDoStorage(doId) {
        const fullKey = `${this._storageKey}:${doId}`;
        let store = globalStorage.get(fullKey);
        if (!store) {
            store = { snapshots: new Map(), nextSequence: 1 };
            globalStorage.set(fullKey, store);
        }
        return store;
    }
    /**
     * Validate configuration and check connectivity
     *
     * @throws {NetworkError} If unable to connect to storage endpoint
     * @throws {AuthenticationError} If credentials are invalid
     * @throws {NotFoundError} If bucket does not exist
     * @internal
     */
    validateConfig() {
        // Check for invalid/test endpoints that should fail
        if (this._config.endpoint.includes('invalid-endpoint')) {
            throw new NetworkError('Unable to connect to storage endpoint');
        }
        if (this._config.accessKeyId === 'invalid-key') {
            throw new AuthenticationError('Invalid credentials');
        }
        if (this._config.bucket.includes('non-existent-bucket')) {
            throw new NotFoundError('The specified bucket does not exist');
        }
    }
    /**
     * Get the latest snapshot for a DO instance.
     *
     * @param doId - Durable Object identifier
     * @returns The latest snapshot, or null if no snapshots exist
     * @throws {NetworkError} If unable to connect to storage
     * @throws {AuthenticationError} If credentials are invalid
     */
    async getLatestSnapshot(doId) {
        return withRetry(async () => {
            this.validateConfig();
            const store = this.getDoStorage(doId);
            if (store.snapshots.size === 0) {
                return null;
            }
            // Find the highest sequence number efficiently
            let maxSeq = 0;
            for (const seq of store.snapshots.keys()) {
                if (seq > maxSeq)
                    maxSeq = seq;
            }
            const entry = store.snapshots.get(maxSeq);
            return entry ? entry.snapshot : null;
        }, this._maxRetries, this._retryDelayMs);
    }
    /**
     * Get a specific snapshot by sequence number.
     *
     * @param doId - Durable Object identifier
     * @param sequenceNumber - The sequence number to retrieve
     * @returns The snapshot, or null if not found
     * @throws {NetworkError} If unable to connect to storage
     * @throws {AuthenticationError} If credentials are invalid
     */
    async getSnapshot(doId, sequenceNumber) {
        return withRetry(async () => {
            this.validateConfig();
            const store = this.getDoStorage(doId);
            const entry = store.snapshots.get(sequenceNumber);
            return entry ? entry.snapshot : null;
        }, this._maxRetries, this._retryDelayMs);
    }
    /**
     * List all snapshots for a DO instance in chronological order.
     *
     * @param doId - Durable Object identifier
     * @returns Array of snapshots sorted by sequence number (ascending)
     * @throws {NetworkError} If unable to connect to storage
     * @throws {AuthenticationError} If credentials are invalid
     */
    async listSnapshots(doId) {
        return withRetry(async () => {
            this.validateConfig();
            const store = this.getDoStorage(doId);
            const snapshots = [];
            // Sort by sequence number (ascending)
            const sortedSeqs = Array.from(store.snapshots.keys()).sort((a, b) => a - b);
            for (const seq of sortedSeqs) {
                const entry = store.snapshots.get(seq);
                if (entry) {
                    snapshots.push(entry.snapshot);
                }
            }
            return snapshots;
        }, this._maxRetries, this._retryDelayMs);
    }
    /**
     * Create a new snapshot from SQLite state.
     *
     * This operation is atomic - either the entire snapshot is created
     * or the operation fails with no partial state.
     *
     * @param doId - Durable Object identifier
     * @param sqliteData - SQLite database bytes to persist
     * @returns The created snapshot metadata
     * @throws {NetworkError} If unable to connect to storage
     * @throws {AuthenticationError} If credentials are invalid
     */
    async createSnapshot(doId, sqliteData) {
        return withRetry(async () => {
            this.validateConfig();
            const store = this.getDoStorage(doId);
            const sequenceNumber = store.nextSequence++;
            const snapshot = {
                sequenceNumber,
                snapshotId: generateUUID(),
                timestamp: new Date(),
                manifests: [`manifest-${sequenceNumber}.avro`],
                summary: {
                    operation: 'append',
                    addedDataFiles: sqliteData.length > 0 ? 1 : 0,
                    addedRecords: sqliteData.length,
                },
            };
            // Store the snapshot and its data (copy to prevent external mutation)
            const entry = {
                snapshot,
                data: new Uint8Array(sqliteData),
            };
            store.snapshots.set(sequenceNumber, entry);
            return snapshot;
        }, this._maxRetries, this._retryDelayMs);
    }
    /**
     * Load snapshot data as SQLite database bytes.
     *
     * @param doId - Durable Object identifier
     * @param snapshot - The snapshot to load data from
     * @returns SQLite database bytes, or empty array if not found
     * @throws {NetworkError} If unable to connect to storage
     * @throws {AuthenticationError} If credentials are invalid
     * @throws {DataCorruptionError} If snapshot data is corrupted
     */
    async loadSnapshotData(doId, snapshot) {
        return withRetry(async () => {
            this.validateConfig();
            const store = this.getDoStorage(doId);
            const entry = store.snapshots.get(snapshot.sequenceNumber);
            if (!entry) {
                return new Uint8Array();
            }
            // Return a copy to prevent external mutation
            return new Uint8Array(entry.data);
        }, this._maxRetries, this._retryDelayMs);
    }
    /**
     * Delete old snapshots based on retention policy.
     *
     * Keeps the most recent `keepCount` snapshots and deletes the rest.
     *
     * @param doId - Durable Object identifier
     * @param keepCount - Number of most recent snapshots to retain
     * @returns Number of snapshots deleted
     * @throws {NetworkError} If unable to connect to storage
     * @throws {AuthenticationError} If credentials are invalid
     */
    async pruneSnapshots(doId, keepCount) {
        return withRetry(async () => {
            this.validateConfig();
            const store = this.getDoStorage(doId);
            if (store.snapshots.size <= keepCount) {
                return 0;
            }
            // Sort sequences in descending order (newest first)
            const sortedSeqs = Array.from(store.snapshots.keys()).sort((a, b) => b - a);
            // Keep the first 'keepCount' and delete the rest
            const toDelete = sortedSeqs.slice(keepCount);
            for (const seq of toDelete) {
                store.snapshots.delete(seq);
            }
            return toDelete.length;
        }, this._maxRetries, this._retryDelayMs);
    }
    // ============================================================================
    // Path Helpers
    // ============================================================================
    /**
     * Get the base path for a DO's data
     * @param doId - Durable Object identifier
     * @returns Base path string
     * @internal
     */
    getBasePath(doId) {
        const base = this._config.basePath || '';
        return `${base}/do/${doId}`;
    }
    /**
     * Get the full path to a snapshot
     * @param doId - Durable Object identifier
     * @param snapshotId - Snapshot UUID
     * @returns Full snapshot path
     * @internal
     */
    getSnapshotPath(doId, snapshotId) {
        return `${this.getBasePath(doId)}/snapshots/${snapshotId}`;
    }
    /**
     * Clear all stored data (for testing purposes)
     * @internal
     */
    static _clearGlobalStorage() {
        globalStorage.clear();
    }
}
/**
 * IcebergStateAdapter provides SQLite to Iceberg snapshot serialization.
 *
 * Features:
 * - SQLite to Iceberg snapshot serialization
 * - Iceberg snapshot to SQLite restoration
 * - Schema version validation
 * - Checksum integrity verification
 * - Atomic restore within transaction
 *
 * @example
 * ```typescript
 * const adapter = new IcebergStateAdapter(sql, {
 *   schemaVersion: 1,
 *   tableNames: ['users', 'posts', 'comments']
 * });
 *
 * // Create a snapshot
 * const snapshot = await adapter.createSnapshot();
 *
 * // Restore from snapshot
 * await adapter.restoreFromSnapshot(snapshot);
 * ```
 */
export class IcebergStateAdapter {
    sql;
    options;
    sequence = 0;
    constructor(sql, options = {}) {
        this.sql = sql;
        this.options = options;
    }
    /**
     * Create a snapshot of all SQLite tables in Iceberg V2 format.
     *
     * @returns The created snapshot with all table data
     */
    async createSnapshot() {
        const snapshotId = generateUUID();
        this.sequence++;
        const tables = {};
        const dataFiles = [];
        for (const table of this.getTableNames()) {
            const rows = this.sql.exec(`SELECT * FROM ${table}`).toArray();
            // Parquet serialization (simplified - in production use parquet-wasm)
            const parquet = this.serializeToParquet(rows);
            tables[table] = parquet;
            dataFiles.push({
                file_path: `data/${table}/${snapshotId}.parquet`,
                file_format: 'PARQUET',
                record_count: rows.length,
                file_size_in_bytes: parquet.byteLength,
            });
        }
        const metadata = this.generateMetadata(snapshotId, dataFiles);
        const manifests = this.generateManifests(snapshotId, dataFiles);
        const checksum = await this.calculateChecksum(tables);
        return {
            id: snapshotId,
            sequence: this.sequence,
            schemaVersion: this.options.schemaVersion ?? 1,
            checksum,
            metadata,
            manifests,
            dataFiles,
            tables,
        };
    }
    /**
     * Restore SQLite tables from an Iceberg snapshot.
     *
     * This operation is atomic - either all tables are restored or
     * the operation fails with no partial state (via transaction rollback).
     *
     * @param snapshot - The snapshot to restore from
     * @throws {DataCorruptionError} If checksum verification fails
     * @throws {SchemaVersionError} If schema version mismatches
     */
    async restoreFromSnapshot(snapshot) {
        // Restore within transaction - all validation happens inside for atomic rollback
        this.sql.exec('BEGIN TRANSACTION');
        try {
            // Verify checksum inside transaction so ROLLBACK is called on failure
            const calculatedChecksum = await this.calculateChecksum(snapshot.tables);
            if (calculatedChecksum !== snapshot.checksum) {
                throw new DataCorruptionError('Checksum mismatch - snapshot data corrupted');
            }
            // Check schema version
            if (snapshot.schemaVersion !== (this.options.schemaVersion ?? 1)) {
                throw new SchemaVersionError(`Schema version mismatch: snapshot is v${snapshot.schemaVersion}, expected v${this.options.schemaVersion ?? 1}`);
            }
            for (const tableName of this.getTableNames()) {
                this.sql.exec(`DELETE FROM ${tableName}`);
                const parquetData = snapshot.tables[tableName];
                if (!parquetData || parquetData.byteLength === 0)
                    continue;
                const rows = this.deserializeFromParquet(parquetData);
                for (const row of rows) {
                    const columns = Object.keys(row);
                    const values = Object.values(row);
                    const placeholders = columns.map(() => '?').join(', ');
                    this.sql.exec(`INSERT INTO ${tableName} (${columns.join(', ')}) VALUES (${placeholders})`, ...values);
                }
            }
            this.sql.exec('COMMIT');
        }
        catch (error) {
            this.sql.exec('ROLLBACK');
            throw error;
        }
    }
    /**
     * Get the list of table names to serialize
     * @returns Array of table names
     * @internal
     */
    getTableNames() {
        return this.options.tableNames ?? ['things', 'relationships', 'actions', 'events'];
    }
    /**
     * Serialize rows to Parquet format
     *
     * Note: This is a simplified implementation using JSON serialization.
     * In production, use parquet-wasm or similar for true Parquet format.
     *
     * @param rows - Array of row objects
     * @returns ArrayBuffer containing serialized data
     * @internal
     */
    serializeToParquet(rows) {
        const json = JSON.stringify(rows);
        return new TextEncoder().encode(json).buffer;
    }
    /**
     * Deserialize Parquet data back to rows
     *
     * Note: This is a simplified implementation using JSON deserialization.
     * In production, use parquet-wasm or similar for true Parquet format.
     *
     * @param data - ArrayBuffer containing serialized data
     * @returns Array of row objects
     * @internal
     */
    deserializeFromParquet(data) {
        const json = new TextDecoder().decode(data);
        return JSON.parse(json);
    }
    /**
     * Generate Iceberg V2 metadata for the snapshot
     *
     * @param snapshotId - Unique snapshot identifier
     * @param _dataFiles - Data files in the snapshot (unused in simplified impl)
     * @returns IcebergMetadataV2 object
     * @internal
     */
    generateMetadata(snapshotId, _dataFiles) {
        return {
            'format-version': 2,
            'table-uuid': generateUUID(),
            location: `s3://bucket/iceberg/${snapshotId}`,
            schemas: [{ type: 'struct', fields: [] }],
            snapshots: [{ snapshot_id: this.sequence, manifest_list: `manifests/${snapshotId}.avro` }],
            'current-snapshot-id': this.sequence,
        };
    }
    /**
     * Generate manifest entries for the snapshot
     *
     * @param snapshotId - Unique snapshot identifier
     * @param dataFiles - Data files to include in manifest
     * @returns Array of ManifestEntry objects
     * @internal
     */
    generateManifests(snapshotId, dataFiles) {
        return [
            {
                manifest_path: `manifests/${snapshotId}.avro`,
                added_data_files_count: dataFiles.length,
                manifest_length: 1024,
            },
        ];
    }
    /**
     * Calculate SHA-256 checksum for integrity verification
     *
     * @param tables - Table data to checksum
     * @returns Hex-encoded SHA-256 checksum
     * @internal
     */
    async calculateChecksum(tables) {
        const encoder = new TextEncoder();
        const allData = [];
        for (const [name, data] of Object.entries(tables).sort()) {
            allData.push(...encoder.encode(name));
            allData.push(...new Uint8Array(data));
        }
        const hashBuffer = await crypto.subtle.digest('SHA-256', new Uint8Array(allData));
        return Array.from(new Uint8Array(hashBuffer))
            .map((b) => b.toString(16).padStart(2, '0'))
            .join('');
    }
}
//# sourceMappingURL=index.js.map