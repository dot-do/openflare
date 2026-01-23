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
import { OpenFlareError, type OpenFlareErrorOptions } from '@openflare/errors';
/**
 * Base error class for Iceberg adapter errors
 */
export declare class IcebergError extends OpenFlareError {
    constructor(message: string, code: string, options?: OpenFlareErrorOptions);
}
/**
 * Error thrown when network connectivity fails
 */
export declare class NetworkError extends IcebergError {
    constructor(message: string, options?: OpenFlareErrorOptions);
}
/**
 * Error thrown when authentication fails
 */
export declare class AuthenticationError extends IcebergError {
    constructor(message: string, options?: OpenFlareErrorOptions);
}
/**
 * Error thrown when a bucket or resource is not found
 */
export declare class NotFoundError extends IcebergError {
    constructor(message: string, options?: OpenFlareErrorOptions);
}
/**
 * Error thrown when data is corrupted or invalid
 */
export declare class DataCorruptionError extends IcebergError {
    constructor(message: string, options?: OpenFlareErrorOptions);
}
/**
 * Error thrown when schema version mismatches
 */
export declare class SchemaVersionError extends IcebergError {
    constructor(message: string, options?: OpenFlareErrorOptions);
}
/**
 * Error thrown when configuration validation fails
 */
export declare class ValidationError extends IcebergError {
    constructor(message: string, options?: OpenFlareErrorOptions);
}
/**
 * Iceberg V2 metadata format
 */
export interface IcebergMetadataV2 {
    /** Format version (always 2 for V2) */
    'format-version': 2;
    /** Unique table identifier */
    'table-uuid': string;
    /** Base location for data files */
    location: string;
    /** Schema definitions */
    schemas: IcebergSchemaV2[];
    /** Snapshot history */
    snapshots: IcebergSnapshotV2[];
    /** Current active snapshot ID */
    'current-snapshot-id': number;
}
/**
 * Iceberg V2 schema definition
 */
export interface IcebergSchemaV2 {
    /** Schema identifier */
    'schema-id'?: number;
    /** Schema type (typically 'struct') */
    type?: string;
    /** Field definitions */
    fields: IcebergFieldV2[];
}
/**
 * Iceberg V2 field definition
 */
export interface IcebergFieldV2 {
    /** Field identifier */
    id: number;
    /** Field name */
    name: string;
    /** Whether the field is required */
    required: boolean;
    /** Field type (e.g., 'string', 'int', 'long') */
    type: string;
}
/**
 * Iceberg V2 snapshot metadata
 */
export interface IcebergSnapshotV2 {
    /** Snapshot ID (kebab-case) */
    'snapshot-id'?: number;
    /** Snapshot ID (snake_case for compatibility) */
    snapshot_id?: number;
    /** Sequence number */
    'sequence-number'?: number;
    /** Timestamp in milliseconds */
    'timestamp-ms'?: number;
    /** Summary statistics */
    summary?: Record<string, string>;
    /** Path to manifest list (kebab-case) */
    'manifest-list'?: string;
    /** Path to manifest list (snake_case for compatibility) */
    manifest_list?: string;
}
/**
 * Manifest entry for tracking data files
 */
export interface ManifestEntry {
    /** Path to the manifest file */
    manifest_path: string;
    /** Number of data files added */
    added_data_files_count: number;
    /** Size of the manifest in bytes */
    manifest_length: number;
}
/**
 * Data file entry in Parquet format
 */
export interface DataFile {
    /** Path to the data file */
    file_path: string;
    /** File format (always 'PARQUET') */
    file_format: 'PARQUET';
    /** Number of records in the file */
    record_count: number;
    /** Size of the file in bytes */
    file_size_in_bytes: number;
}
/**
 * Configuration for the IcebergAdapter
 */
export interface IcebergConfig {
    /** S3-compatible endpoint URL (e.g., 'https://s3.amazonaws.com') */
    endpoint: string;
    /** Bucket name for storage */
    bucket: string;
    /** AWS-style access key ID (mutually exclusive with jwtToken) */
    accessKeyId?: string;
    /** AWS-style secret access key (required if accessKeyId is set) */
    secretAccessKey?: string;
    /** JWT token for authorized storage access (mutually exclusive with accessKeyId) */
    jwtToken?: string;
    /** Base path within bucket (default: '') */
    basePath?: string;
    /** Maximum retry attempts for transient failures (default: 3) */
    maxRetries?: number;
    /** Base delay between retries in milliseconds (default: 100) */
    retryDelayMs?: number;
}
/**
 * Represents a point-in-time snapshot of DO state
 */
export interface IcebergSnapshot {
    /** Monotonically increasing sequence number */
    sequenceNumber: number;
    /** Unique snapshot identifier (UUID v4) */
    snapshotId: string;
    /** When the snapshot was created */
    timestamp: Date;
    /** Paths to Avro manifest files */
    manifests: string[];
    /** Summary statistics for the snapshot */
    summary: {
        /** Type of operation (e.g., 'append') */
        operation: string;
        /** Number of data files added */
        addedDataFiles: number;
        /** Number of records added */
        addedRecords: number;
    };
}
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
export declare class IcebergAdapter {
    private readonly _config;
    private readonly _storageKey;
    private readonly _maxRetries;
    private readonly _retryDelayMs;
    /**
     * Create a new IcebergAdapter
     * @param config - Configuration options
     * @throws {ValidationError} If any timeout configuration values are invalid
     */
    constructor(config: IcebergConfig);
    /**
     * Validate timeout configuration values
     * @throws {ValidationError} If any timeout values are invalid
     * @internal
     */
    private validateTimeoutConfig;
    /**
     * Get storage for a specific DO
     * @param doId - Durable Object identifier
     * @returns Storage for the DO
     * @internal
     */
    private getDoStorage;
    /**
     * Validate configuration and check connectivity
     *
     * @throws {NetworkError} If unable to connect to storage endpoint
     * @throws {AuthenticationError} If credentials are invalid
     * @throws {NotFoundError} If bucket does not exist
     * @internal
     */
    private validateConfig;
    /**
     * Get the latest snapshot for a DO instance.
     *
     * @param doId - Durable Object identifier
     * @returns The latest snapshot, or null if no snapshots exist
     * @throws {NetworkError} If unable to connect to storage
     * @throws {AuthenticationError} If credentials are invalid
     */
    getLatestSnapshot(doId: string): Promise<IcebergSnapshot | null>;
    /**
     * Get a specific snapshot by sequence number.
     *
     * @param doId - Durable Object identifier
     * @param sequenceNumber - The sequence number to retrieve
     * @returns The snapshot, or null if not found
     * @throws {NetworkError} If unable to connect to storage
     * @throws {AuthenticationError} If credentials are invalid
     */
    getSnapshot(doId: string, sequenceNumber: number): Promise<IcebergSnapshot | null>;
    /**
     * List all snapshots for a DO instance in chronological order.
     *
     * @param doId - Durable Object identifier
     * @returns Array of snapshots sorted by sequence number (ascending)
     * @throws {NetworkError} If unable to connect to storage
     * @throws {AuthenticationError} If credentials are invalid
     */
    listSnapshots(doId: string): Promise<IcebergSnapshot[]>;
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
    createSnapshot(doId: string, sqliteData: Uint8Array): Promise<IcebergSnapshot>;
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
    loadSnapshotData(doId: string, snapshot: IcebergSnapshot): Promise<Uint8Array>;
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
    pruneSnapshots(doId: string, keepCount: number): Promise<number>;
    /**
     * Get the base path for a DO's data
     * @param doId - Durable Object identifier
     * @returns Base path string
     * @internal
     */
    private getBasePath;
    /**
     * Get the full path to a snapshot
     * @param doId - Durable Object identifier
     * @param snapshotId - Snapshot UUID
     * @returns Full snapshot path
     * @internal
     */
    private getSnapshotPath;
    /**
     * Clear all stored data (for testing purposes)
     * @internal
     */
    static _clearGlobalStorage(): void;
}
/**
 * Extended snapshot with full Iceberg V2 metadata
 */
export interface IcebergStateSnapshot {
    /** Unique snapshot identifier */
    id: string;
    /** Monotonically increasing sequence number */
    sequence: number;
    /** Schema version for migration compatibility */
    schemaVersion: number;
    /** SHA-256 checksum for integrity verification */
    checksum: string;
    /** Iceberg V2 metadata */
    metadata: IcebergMetadataV2;
    /** Manifest entries */
    manifests: ManifestEntry[];
    /** Parquet data files */
    dataFiles: DataFile[];
    /** Table data as Parquet-serialized buffers */
    tables: Record<string, ArrayBuffer>;
}
/**
 * Options for IcebergStateAdapter
 */
export interface IcebergStateAdapterOptions {
    /** Schema version for migration validation (default: 1) */
    schemaVersion?: number;
    /** Table names to serialize (default: ['things', 'relationships', 'actions', 'events']) */
    tableNames?: string[];
}
/**
 * SQLite connection interface for state adapter
 */
export interface SqliteConnection {
    exec(query: string, ...params: unknown[]): {
        toArray(): unknown[];
    };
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
export declare class IcebergStateAdapter {
    private sql;
    private options;
    private sequence;
    constructor(sql: SqliteConnection, options?: IcebergStateAdapterOptions);
    /**
     * Create a snapshot of all SQLite tables in Iceberg V2 format.
     *
     * @returns The created snapshot with all table data
     */
    createSnapshot(): Promise<IcebergStateSnapshot>;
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
    restoreFromSnapshot(snapshot: IcebergStateSnapshot): Promise<void>;
    /**
     * Get the list of table names to serialize
     * @returns Array of table names
     * @internal
     */
    private getTableNames;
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
    private serializeToParquet;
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
    private deserializeFromParquet;
    /**
     * Generate Iceberg V2 metadata for the snapshot
     *
     * @param snapshotId - Unique snapshot identifier
     * @param _dataFiles - Data files in the snapshot (unused in simplified impl)
     * @returns IcebergMetadataV2 object
     * @internal
     */
    private generateMetadata;
    /**
     * Generate manifest entries for the snapshot
     *
     * @param snapshotId - Unique snapshot identifier
     * @param dataFiles - Data files to include in manifest
     * @returns Array of ManifestEntry objects
     * @internal
     */
    private generateManifests;
    /**
     * Calculate SHA-256 checksum for integrity verification
     *
     * @param tables - Table data to checksum
     * @returns Hex-encoded SHA-256 checksum
     * @internal
     */
    private calculateChecksum;
}
//# sourceMappingURL=index.d.ts.map