/**
 * TransactionLog - Write-Ahead Log interface for state durability
 *
 * Provides durability guarantees for StatelessDOState by logging
 * all state mutations before applying them. On crash recovery,
 * the log is replayed to restore consistent state.
 *
 * @module @openflare/do/wal
 */
import { OpenFlareError } from '@openflare/errors';
// ============================================================================
// Error Types
// ============================================================================
/**
 * Base error class for WAL-related errors
 */
export class WALError extends OpenFlareError {
    constructor(message, code, options) {
        super(message, code, options);
        this.name = 'WALError';
    }
}
/**
 * Error thrown when log is corrupted or invalid
 */
export class LogCorruptionError extends WALError {
    /** The sequence number where corruption was detected */
    sequence;
    constructor(message, sequence, options) {
        super(message, 'WAL_CORRUPTION', {
            ...options,
            details: {
                sequence,
                ...options?.details,
            },
        });
        this.name = 'LogCorruptionError';
        this.sequence = sequence;
    }
}
/**
 * Error thrown when sequence number is invalid
 */
export class SequenceError extends WALError {
    constructor(message, options) {
        super(message, 'WAL_SEQUENCE_ERROR', options);
        this.name = 'SequenceError';
    }
}
/**
 * Error thrown when storage operations fail
 */
export class StorageError extends WALError {
    constructor(message, options) {
        super(message, 'WAL_STORAGE_ERROR', options);
        this.name = 'StorageError';
    }
}
// ============================================================================
// Utility Functions
// ============================================================================
/**
 * Calculate SHA-256 checksum for a log entry payload
 *
 * @param payload - The payload to checksum
 * @returns Hex-encoded SHA-256 checksum
 */
export async function calculateChecksum(payload) {
    const encoder = new TextEncoder();
    const data = encoder.encode(JSON.stringify(payload));
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
}
/**
 * Verify a log entry's checksum
 *
 * @param entry - The entry to verify
 * @returns true if checksum is valid
 */
export async function verifyChecksum(entry) {
    const calculated = await calculateChecksum(entry.payload);
    return calculated === entry.checksum;
}
/**
 * Create a log entry with auto-generated checksum
 *
 * @param params - Entry parameters (excluding checksum)
 * @returns Complete log entry with checksum
 */
export async function createLogEntry(params) {
    const checksum = await calculateChecksum(params.payload);
    return {
        ...params,
        checksum,
    };
}
/**
 * Default JSON serializer for log entries
 */
export const defaultSerializer = {
    serialize(entry) {
        const json = JSON.stringify(entry);
        return new TextEncoder().encode(json);
    },
    deserialize(data) {
        const json = new TextDecoder().decode(data);
        return JSON.parse(json);
    },
};
//# sourceMappingURL=transaction-log.js.map