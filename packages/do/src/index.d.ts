/**
 * @openflare/do - Portable Durable Objects runtime
 *
 * Runtime adapter for running Durable Objects on any platform with full state persistence.
 *
 * This package provides:
 * - StatelessDOState: DurableObjectState implementation using DoSQL
 * - IcebergAdapter: State persistence to Apache Iceberg format
 * - IcebergStateAdapter: SQLite to Iceberg V2 serialization
 * - FencingManager: Distributed locking for single-writer semantics
 * - TransactionLog: Write-Ahead Log for crash recovery
 *
 * @example Basic Durable Object with StatelessDOState
 * ```typescript
 * import { StatelessDOState } from '@openflare/do';
 * import { IcebergAdapter } from '@openflare/do';
 *
 * // Create an Iceberg adapter for persistence
 * const iceberg = new IcebergAdapter({
 *   bucket: 'my-bucket',
 *   prefix: 'do-state/',
 *   credentials: { ... }
 * });
 *
 * // Initialize DO state
 * const state = new StatelessDOState({
 *   id: 'my-do-instance-123',
 *   iceberg
 * });
 *
 * // Load persisted state on cold start
 * await state.loadFromIceberg();
 *
 * // Use standard DO storage operations
 * await state.storage.put('counter', 0);
 * const count = await state.storage.get('counter');
 *
 * // Persist state changes
 * await state.saveToIceberg();
 * ```
 *
 * @example Using Durable Object Storage with transactions
 * ```typescript
 * import { StatelessDOState } from '@openflare/do';
 *
 * class CounterDO {
 *   state: StatelessDOState;
 *
 *   constructor(state: StatelessDOState) {
 *     this.state = state;
 *   }
 *
 *   async increment() {
 *     // Atomic transaction
 *     await this.state.storage.transaction(async (txn) => {
 *       const count = (await txn.get<number>('count')) || 0;
 *       await txn.put('count', count + 1);
 *     });
 *   }
 *
 *   async getCount() {
 *     return (await this.state.storage.get<number>('count')) || 0;
 *   }
 * }
 * ```
 *
 * @example Using FencingManager for distributed locking
 * ```typescript
 * import { FencingManager } from '@openflare/do';
 *
 * // Create fencing manager with lease configuration
 * const fencing = new FencingManager({
 *   lockService: myDistributedLockService,
 *   lease: {
 *     durationMs: 30000, // 30 seconds
 *     renewalIntervalMs: 10000 // renew every 10 seconds
 *   }
 * });
 *
 * // Acquire exclusive lock
 * const token = await fencing.acquireLock('resource-id');
 *
 * try {
 *   // Perform single-writer operations
 *   await doWork();
 * } finally {
 *   // Always release the lock
 *   await fencing.releaseLock(token);
 * }
 * ```
 *
 * @example Using Write-Ahead Log for durability
 * ```typescript
 * import { R2TransactionLog } from '@openflare/do';
 *
 * // Create WAL backed by R2
 * const wal = new R2TransactionLog({
 *   bucket: r2Bucket,
 *   prefix: 'wal/',
 *   instanceId: 'do-123'
 * });
 *
 * // Append operations to log
 * await wal.append({
 *   operation: 'put',
 *   key: 'user:123',
 *   value: { name: 'Alice' }
 * });
 *
 * // Create checkpoint
 * await wal.checkpoint();
 *
 * // Recover from log on restart
 * const result = await wal.recover();
 * console.log(`Recovered ${result.entriesReplayed} entries`);
 * ```
 *
 * @packageDocumentation
 */
export { StatelessDOState, type StatelessDOStateOptions, DoSQLStorage, createDoSQLStorage, type DoSQLStorageOptions } from './state/index.js';
export { IcebergAdapter, IcebergStateAdapter, IcebergError, NetworkError, AuthenticationError, NotFoundError, DataCorruptionError, SchemaVersionError, type IcebergConfig, type IcebergSnapshot, type IcebergStateSnapshot, type IcebergStateAdapterOptions, type SqliteConnection, type IcebergMetadataV2, type IcebergSchemaV2, type IcebergFieldV2, type IcebergSnapshotV2, type ManifestEntry, type DataFile, } from './iceberg/index.js';
export { FencingManager, type FencingToken, type FencingConfig, type DistributedLockService, type QuorumCallback, type LeaseConfig, FencingError, LockContentionError, TokenError, NetworkError as FencingNetworkError, AuthenticationError as FencingAuthenticationError, StaleLeaderError, QuorumError, } from './fencing/index.js';
export { ErrorCode, ErrorCodeToHttpStatus, DomainError, ValidationError, NotFoundError as DomainNotFoundError, UnauthorizedError, ForbiddenError, ConflictError, InternalError, TimeoutError, ServiceUnavailableError, type ApiError, type ApiErrorWithStatus, } from './errors/index.js';
export { WALError, LogCorruptionError, SequenceError, StorageError, type LogOperationType, type LogEntry, type LogPayload, type PutPayload, type PutMultiPayload, type DeletePayload, type DeleteMultiPayload, type DeleteAllPayload, type SqlExecPayload, type CheckpointPayload, type TransactionPayload, type TransactionLogConfig, type LogSerializer, type RecoveryResult, type TransactionLog, R2TransactionLog, type R2TransactionLogConfig, InMemoryTransactionLog, calculateChecksum, verifyChecksum, createLogEntry, defaultSerializer, } from './wal/index.js';
export { listWithPrefix, listWithCursor, binarySearchPrefix, binarySearchGreater, encodeCursor, decodeCursor, type ListOptions, type ListResult, type CursorType, } from './utils/list-utils.js';
export type { DurableObjectState, DurableObjectStorage } from '@cloudflare/workers-types';
//# sourceMappingURL=index.d.ts.map