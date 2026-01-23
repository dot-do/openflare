/**
 * @openflare/runtime
 *
 * Runtime adapter for running Durable Objects on any platform.
 *
 * This package provides:
 * - StatelessDOState: DurableObjectState implementation using sql.js
 * - IcebergAdapter: State persistence to Apache Iceberg format
 * - IcebergStateAdapter: SQLite to Iceberg V2 serialization
 * - FencingManager: Distributed locking for single-writer semantics
 */

export { StatelessDOState, type StatelessDOStateOptions, DoSQLStorage, createDoSQLStorage, type DoSQLStorageOptions } from './state/index.js';
export {
  IcebergAdapter,
  IcebergStateAdapter,
  // Error types
  IcebergError,
  NetworkError,
  AuthenticationError,
  NotFoundError,
  DataCorruptionError,
  SchemaVersionError,
  // Configuration types
  type IcebergConfig,
  type IcebergSnapshot,
  type IcebergStateSnapshot,
  type IcebergStateAdapterOptions,
  type SqliteConnection,
  // Iceberg V2 metadata types
  type IcebergMetadataV2,
  type IcebergSchemaV2,
  type IcebergFieldV2,
  type IcebergSnapshotV2,
  type ManifestEntry,
  type DataFile,
} from './iceberg/index.js';
export {
  FencingManager,
  // Token and configuration types
  type FencingToken,
  type FencingConfig,
  type DistributedLockService,
  type QuorumCallback,
  type LeaseConfig,
  // Error types
  FencingError,
  LockContentionError,
  TokenError,
  NetworkError as FencingNetworkError,
  AuthenticationError as FencingAuthenticationError,
  StaleLeaderError,
  QuorumError,
} from './fencing/index.js';

// Re-export types for convenience
export type { DurableObjectState, DurableObjectStorage } from '@cloudflare/workers-types';
