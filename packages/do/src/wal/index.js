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
WALError, LogCorruptionError, SequenceError, StorageError, 
// Utility functions
calculateChecksum, verifyChecksum, createLogEntry, defaultSerializer, } from './transaction-log.js';
// Export R2 implementation
export { R2TransactionLog, InMemoryTransactionLog, } from './r2-wal.js';
//# sourceMappingURL=index.js.map