/**
 * FencingManager - Distributed locking for single-writer semantics
 *
 * Ensures only one instance can write to a DO's state at a time,
 * preventing split-brain scenarios in distributed deployments.
 *
 * Features:
 * - Monotonically increasing sequence numbers for token ordering
 * - Configurable lock TTL with automatic expiration
 * - Race condition handling with mutex-protected operations
 * - Retry logic for transient failures
 * - Epoch/term tracking for leader election cycles
 * - Pluggable distributed lock service interface (etcd, Redis, ZooKeeper)
 * - Quorum-based consensus support
 * - Split-brain detection and resolution
 * - Lease management with automatic renewal
 *
 * @module @openflare/do/fencing
 */
import { OpenFlareError, type OpenFlareErrorOptions } from '@openflare/errors';
/**
 * Base error class for fencing-related errors
 */
export declare class FencingError extends OpenFlareError {
    constructor(message: string, code: string, options?: OpenFlareErrorOptions);
}
/**
 * Error thrown when lock acquisition fails due to contention
 */
export declare class LockContentionError extends FencingError {
    /** Instance ID that currently holds the lock */
    readonly holderId: string;
    constructor(holderId: string, options?: OpenFlareErrorOptions);
}
/**
 * Error thrown when a token operation fails
 */
export declare class TokenError extends FencingError {
    constructor(message: string, options?: OpenFlareErrorOptions);
}
/**
 * Error thrown when network connectivity fails
 */
export declare class NetworkError extends FencingError {
    constructor(message: string, options?: OpenFlareErrorOptions);
}
/**
 * Error thrown when authentication fails
 */
export declare class AuthenticationError extends FencingError {
    constructor(message: string, options?: OpenFlareErrorOptions);
}
/**
 * Error thrown when a stale leader attempts an operation
 */
export declare class StaleLeaderError extends FencingError {
    /** The current valid leader's ID */
    readonly currentLeaderId: string;
    /** The current valid epoch */
    readonly currentEpoch: number;
    constructor(currentLeaderId: string, currentEpoch: number, options?: OpenFlareErrorOptions);
}
/**
 * Error thrown when quorum cannot be achieved
 */
export declare class QuorumError extends FencingError {
    constructor(message: string, options?: OpenFlareErrorOptions);
}
/**
 * Error thrown when configuration validation fails
 */
export declare class ValidationError extends FencingError {
    constructor(message: string, options?: OpenFlareErrorOptions);
}
/**
 * A fencing token that proves ownership of a distributed lock.
 *
 * Tokens are used to prevent split-brain scenarios by ensuring
 * only one writer can modify state at a time.
 */
export interface FencingToken {
    /** Unique token identifier (UUID v4) */
    id: string;
    /** Durable Object this token is for */
    doId: string;
    /** Monotonically increasing sequence number for ordering */
    sequence: number;
    /** When this token expires (must be refreshed before this time) */
    expiresAt: Date;
    /** Instance identifier that holds this token */
    holderId: string;
    /** Epoch/term number - increments on each leader election cycle */
    epoch: number;
    /** Timestamp when the lock was acquired */
    acquiredAt: Date;
}
/**
 * Distributed lock service interface for coordinated leader election.
 *
 * This interface abstracts the distributed lock mechanism used to ensure
 * only one node can be the leader at a time. In production deployments,
 * this should be backed by a distributed consensus system like:
 * - etcd (recommended for Kubernetes environments)
 * - Redis with SETNX/Redlock algorithm
 * - ZooKeeper
 * - Consul
 * - Custom Raft implementation
 *
 * The lock service provides fencing tokens to prevent split-brain scenarios
 * where network partitions could result in multiple nodes thinking they're leader.
 *
 * @example
 * ```typescript
 * // Production implementation with etcd
 * const lockService: DistributedLockService = {
 *   async tryAcquireLock(nodeId, doId) {
 *     const lease = await etcd.lease(30000) // 30s TTL
 *     const token = await etcd.put(`/locks/${doId}`).value(nodeId).lease(lease)
 *     return token.revision // Use revision as fencing token
 *   },
 *   async releaseLock(nodeId, doId) {
 *     await etcd.delete(`/locks/${doId}`)
 *     return true
 *   },
 *   getCurrentHolder(doId) { return cachedLeader },
 *   getFencingToken(doId) { return currentRevision }
 * }
 * ```
 */
export interface DistributedLockService {
    /**
     * Attempt to acquire the leader lock for a specific DO
     * @param nodeId - The unique identifier of the node attempting to acquire the lock
     * @param doId - The Durable Object identifier
     * @returns The fencing token (epoch) on success, or `null` if the lock is already held
     */
    tryAcquireLock(nodeId: string, doId: string): Promise<number | null>;
    /**
     * Release the leader lock for a specific DO
     * @param nodeId - The unique identifier of the node releasing the lock
     * @param doId - The Durable Object identifier
     * @returns `true` if successfully released, `false` if the lock wasn't held by this node
     */
    releaseLock(nodeId: string, doId: string): Promise<boolean>;
    /**
     * Get the node ID of the current lock holder for a specific DO
     * @param doId - The Durable Object identifier
     * @returns The node ID of the current holder, or `null` if no node holds the lock
     */
    getCurrentHolder(doId: string): string | null;
    /**
     * Get the current fencing token (epoch) for a specific DO
     * @param doId - The Durable Object identifier
     * @returns The fencing token of the current lock holder (0 if no holder)
     */
    getFencingToken(doId: string): number;
    /**
     * Refresh the lock lease to prevent expiration
     * @param nodeId - The unique identifier of the node refreshing the lock
     * @param doId - The Durable Object identifier
     * @returns `true` if successfully refreshed, `false` if the lock isn't held by this node
     */
    refreshLock?(nodeId: string, doId: string): Promise<boolean>;
}
/**
 * Callback function for quorum-based consensus
 *
 * This callback is invoked during lock acquisition to verify that a
 * majority of nodes in the cluster agree with the leadership change.
 * It enables integration with distributed consensus protocols.
 *
 * @param nodeId - The node requesting the action
 * @param doId - The Durable Object identifier
 * @param action - Either 'acquire' (become leader) or 'release' (step down)
 * @returns A promise resolving to `true` if quorum is reached, `false` otherwise
 *
 * @example
 * ```typescript
 * const quorumCallback: QuorumCallback = async (nodeId, doId, action) => {
 *   const votes = await pollClusterNodes(nodeId, doId, action)
 *   const majority = Math.floor(clusterSize / 2) + 1
 *   return votes >= majority
 * }
 * ```
 */
export type QuorumCallback = (nodeId: string, doId: string, action: 'acquire' | 'release') => Promise<boolean>;
/**
 * Lease configuration for automatic renewal
 */
export interface LeaseConfig {
    /** Whether automatic renewal is enabled */
    autoRenew: boolean;
    /** Renewal interval in milliseconds (should be less than lock duration) */
    renewalIntervalMs: number;
    /** Callback invoked when lease renewal fails */
    onRenewalFailure?: (error: Error, token: FencingToken) => void;
}
/**
 * Configuration for the FencingManager
 */
export interface FencingConfig {
    /** S3-compatible endpoint URL */
    endpoint: string;
    /** Bucket for lock storage */
    bucket: string;
    /** AWS-style access key ID (mutually exclusive with jwtToken) */
    accessKeyId?: string;
    /** AWS-style secret access key (required if accessKeyId is set) */
    secretAccessKey?: string;
    /** JWT token for authorized storage access (mutually exclusive with accessKeyId) */
    jwtToken?: string;
    /** Lock duration in milliseconds (default: 30000) */
    lockDurationMs?: number;
    /** Unique identifier for this instance (default: random UUID) */
    instanceId?: string;
    /** Maximum retry attempts for transient failures (default: 3) */
    maxRetries?: number;
    /** Base delay between retries in milliseconds (default: 50) */
    retryDelayMs?: number;
    /** External distributed lock service (for production deployments) */
    distributedLockService?: DistributedLockService;
    /** Quorum callback for consensus-based locking */
    quorumCallback?: QuorumCallback;
    /** Lease configuration for automatic renewal */
    leaseConfig?: LeaseConfig;
}
/**
 * Manages fencing tokens for distributed DO deployments.
 *
 * Uses conditional writes to S3/R2 for atomic lock acquisition.
 * Tokens have a TTL to handle instance crashes gracefully.
 *
 * @example
 * ```typescript
 * const manager = new FencingManager({
 *   endpoint: 'https://s3.amazonaws.com',
 *   bucket: 'my-locks',
 *   accessKeyId: 'AKIA...',
 *   secretAccessKey: '...',
 *   lockDurationMs: 30000,
 * });
 *
 * // Acquire a lock
 * const token = await manager.acquire('my-do-id');
 *
 * // Do work with exclusive access...
 *
 * // Periodically refresh if work takes time
 * const refreshed = await manager.refresh(token);
 *
 * // Release when done
 * await manager.release(refreshed);
 * ```
 */
export declare class FencingManager {
    private readonly _config;
    private readonly _instanceId;
    private readonly _lockDurationMs;
    private readonly _storageKey;
    private readonly _maxRetries;
    private readonly _retryDelayMs;
    private readonly _distributedLockService?;
    private readonly _quorumCallback?;
    private readonly _leaseConfig?;
    private readonly _renewalTimers;
    /**
     * Create a new FencingManager
     * @param config - Configuration options
     * @throws {ValidationError} If any timeout configuration values are invalid
     */
    constructor(config: FencingConfig);
    /**
     * Validate timeout configuration values
     * @throws {ValidationError} If any timeout values are invalid
     * @internal
     */
    private validateTimeoutConfig;
    /**
     * Get the instance ID for this manager
     */
    get instanceId(): string;
    /**
     * Validate configuration and check connectivity
     *
     * @throws {NetworkError} If unable to connect to storage endpoint
     * @throws {AuthenticationError} If credentials are invalid
     * @internal
     */
    private validateConfig;
    /**
     * Get the lock path for a DO
     * @param doId - Durable Object identifier
     * @returns The lock path string
     * @internal
     */
    private getLockPath;
    /**
     * Check if a token has expired
     * @param token - Token to check
     * @returns true if expired
     * @internal
     */
    private isExpired;
    /**
     * Create a new expiration date based on lock duration
     * @returns New expiration date
     * @internal
     */
    private newExpirationDate;
    /**
     * Acquire a fencing token for a DO instance.
     *
     * If this instance already holds the lock, the token is refreshed
     * and returned with the same sequence number.
     *
     * @param doId - Durable Object identifier
     * @returns A valid fencing token
     * @throws {LockContentionError} If another instance holds the lock
     * @throws {NetworkError} If unable to connect to storage
     * @throws {AuthenticationError} If credentials are invalid
     *
     * @example
     * ```typescript
     * try {
     *   const token = await manager.acquire('my-do');
     *   // ... do work ...
     * } catch (error) {
     *   if (error instanceof LockContentionError) {
     *     console.log(`Lock held by: ${error.holderId}`);
     *   }
     * }
     * ```
     */
    acquire(doId: string): Promise<FencingToken>;
    /**
     * Acquire lock using external distributed lock service
     * @internal
     */
    private acquireWithDistributedLock;
    /**
     * Release a fencing token.
     *
     * This operation is idempotent - calling release multiple times
     * or on an already-released token will not throw.
     *
     * @param token - The token to release
     * @throws {NetworkError} If unable to connect to storage
     * @throws {AuthenticationError} If credentials are invalid
     *
     * @example
     * ```typescript
     * const token = await manager.acquire('my-do');
     * try {
     *   // ... do work ...
     * } finally {
     *   await manager.release(token);
     * }
     * ```
     */
    release(token: FencingToken): Promise<void>;
    /**
     * Refresh a token's expiration time.
     *
     * Call this periodically during long operations to prevent
     * the lock from expiring while work is in progress.
     *
     * @param token - The token to refresh
     * @returns A new token with extended expiration
     * @throws {TokenError} If the token is no longer valid
     * @throws {NetworkError} If unable to connect to storage
     * @throws {AuthenticationError} If credentials are invalid
     *
     * @example
     * ```typescript
     * let token = await manager.acquire('my-do');
     *
     * // Set up periodic refresh for long operations
     * const refreshInterval = setInterval(async () => {
     *   token = await manager.refresh(token);
     * }, 10000); // Refresh every 10 seconds
     *
     * try {
     *   // ... long running work ...
     * } finally {
     *   clearInterval(refreshInterval);
     *   await manager.release(token);
     * }
     * ```
     */
    refresh(token: FencingToken): Promise<FencingToken>;
    /**
     * Check if this instance holds a valid lock for a DO.
     *
     * @param doId - Durable Object identifier
     * @returns true if this instance holds a valid lock
     * @throws {NetworkError} If unable to connect to storage
     * @throws {AuthenticationError} If credentials are invalid
     */
    isHeld(doId: string): Promise<boolean>;
    /**
     * Validate that a token is still valid for writes.
     *
     * A token is valid if:
     * - It matches the current lock holder
     * - It has the correct sequence number
     * - It has not expired
     *
     * @param token - The token to validate
     * @returns true if the token is valid
     * @throws {NetworkError} If unable to connect to storage
     * @throws {AuthenticationError} If credentials are invalid
     */
    validate(token: FencingToken): Promise<boolean>;
    /**
     * Get the current epoch for a specific DO.
     *
     * The epoch is a monotonically increasing counter that increments
     * with each lock acquisition. It's useful for:
     * - Fencing: Preventing stale writers from modifying state
     * - Ordering: Determining which lock holder is "newer"
     * - Staleness detection: Rejecting operations from old lock holders
     *
     * @param doId - Durable Object identifier
     * @returns The current epoch number (0 if no lock has been held)
     */
    getEpoch(doId: string): Promise<number>;
    /**
     * Check if a token is stale (has been superseded by a higher epoch).
     *
     * A token is stale if another instance has acquired the lock with
     * a higher epoch number. Stale tokens should not be used for writes.
     *
     * @param token - The token to check
     * @returns true if the token is stale
     */
    isStale(token: FencingToken): Promise<boolean>;
    /**
     * Detect and resolve split-brain scenarios.
     *
     * Split-brain occurs when two instances believe they hold the lock
     * (typically due to network partitions). This method checks if
     * another leader exists with a higher epoch and returns information
     * about the current valid leader.
     *
     * @param doId - Durable Object identifier
     * @param myToken - The current token held by this instance (if any)
     * @returns Resolution result with the valid leader information
     *
     * @example
     * ```typescript
     * const myToken = await manager.acquire('my-do');
     * // ... network partition occurs ...
     *
     * const resolution = await manager.resolveSplitBrain('my-do', myToken);
     * if (!resolution.isValidLeader) {
     *   console.log(`Stepping down: ${resolution.validLeaderId} is the leader`);
     *   await manager.release(myToken);
     * }
     * ```
     */
    resolveSplitBrain(doId: string, myToken?: FencingToken): Promise<{
        isValidLeader: boolean;
        validLeaderId: string | null;
        validEpoch: number;
        resolution: 'no_conflict' | 'stepped_down' | 'remained_leader';
    }>;
    /**
     * Validate that a token is still authoritative for writes.
     *
     * This is a stronger check than `validate()` - it also verifies
     * that no other instance has acquired a higher epoch, which could
     * happen during network partitions.
     *
     * Use this before performing critical writes to ensure single-writer
     * semantics are maintained.
     *
     * @param token - The token to validate
     * @returns true if the token is authoritative for writes
     * @throws {StaleLeaderError} If a higher epoch exists (optional, based on throwOnStale)
     */
    validateForWrite(token: FencingToken, throwOnStale?: boolean): Promise<boolean>;
    /**
     * Start automatic lease renewal for a token.
     * @internal
     */
    private startLeaseRenewal;
    /**
     * Stop automatic lease renewal for a DO.
     * @internal
     */
    private stopLeaseRenewal;
    /**
     * Stop all automatic lease renewals and clean up resources.
     * Call this when shutting down the FencingManager.
     */
    shutdown(): Promise<void>;
    /**
     * Get information about the current lock state for debugging/monitoring.
     *
     * @param doId - Durable Object identifier
     * @returns Lock state information
     */
    getLockInfo(doId: string): Promise<{
        isLocked: boolean;
        holderId: string | null;
        epoch: number;
        sequence: number;
        expiresAt: Date | null;
        acquiredAt: Date | null;
        isExpired: boolean;
    }>;
    /**
     * Clear all stored locks (for testing purposes)
     * @internal
     */
    static _clearGlobalLocks(): void;
}
//# sourceMappingURL=index.d.ts.map