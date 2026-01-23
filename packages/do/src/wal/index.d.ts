/**
 * Write-Ahead Log (WAL) module for state durability
 *
 * Provides crash recovery guarantees for StatelessDOState by logging
 * all state mutations before applying them.
 *
 * @module @openflare/do/wal
 */
export { WALError, LogCorruptionError, SequenceError, StorageError, type LogOperationType, type LogEntry, type LogPayload, type PutPayload, type PutMultiPayload, type DeletePayload, type DeleteMultiPayload, type DeleteAllPayload, type SqlExecPayload, type CheckpointPayload, type TransactionPayload, type TransactionLogConfig, type LogSerializer, type RecoveryResult, type TransactionLog, calculateChecksum, verifyChecksum, createLogEntry, defaultSerializer, } from './transaction-log.js';
export { R2TransactionLog, type R2TransactionLogConfig, InMemoryTransactionLog, } from './r2-wal.js';
//# sourceMappingURL=index.d.ts.map