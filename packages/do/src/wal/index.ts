/**
 * Write-Ahead Log (WAL) module for state durability
 *
 * Provides crash recovery guarantees for StatelessDOState by logging
 * all state mutations before applying them.
 *
 * @module @openflare/do/wal
 */

// Export all types and interfaces from transaction-log
export {
  // Error types
  WALError,
  LogCorruptionError,
  SequenceError,
  StorageError,

  // Operation types
  type LogOperationType,

  // Entry types
  type LogEntry,
  type LogPayload,
  type PutPayload,
  type PutMultiPayload,
  type DeletePayload,
  type DeleteMultiPayload,
  type DeleteAllPayload,
  type SqlExecPayload,
  type CheckpointPayload,
  type TransactionPayload,

  // Configuration types
  type TransactionLogConfig,
  type LogSerializer,
  type RecoveryResult,

  // Interface
  type TransactionLog,

  // Utility functions
  calculateChecksum,
  verifyChecksum,
  createLogEntry,
  defaultSerializer,
} from './transaction-log.js';

// Export R2 implementation
export {
  R2TransactionLog,
  type R2TransactionLogConfig,
  InMemoryTransactionLog,
  type WALLogger,
} from './r2-wal.js';
