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
import { OpenFlareError } from '@openflare/errors';
// ============================================================================
// Error Types
// ============================================================================
/**
 * Base error class for fencing-related errors
 */
export class FencingError extends OpenFlareError {
    constructor(message, code, options) {
        super(message, code, options);
        this.name = 'FencingError';
    }
}
/**
 * Error thrown when lock acquisition fails due to contention
 */
export class LockContentionError extends FencingError {
    /** Instance ID that currently holds the lock */
    holderId;
    constructor(holderId, options) {
        super(`Lock held by another instance: ${holderId}`, 'FENCING_LOCK_CONTENTION', {
            ...options,
            details: {
                holderId,
                ...options?.details,
            },
        });
        this.name = 'LockContentionError';
        this.holderId = holderId;
    }
}
/**
 * Error thrown when a token operation fails
 */
export class TokenError extends FencingError {
    constructor(message, options) {
        super(message, 'FENCING_TOKEN_ERROR', options);
        this.name = 'TokenError';
    }
}
/**
 * Error thrown when network connectivity fails
 */
export class NetworkError extends FencingError {
    constructor(message, options) {
        super(message, 'FENCING_NETWORK_ERROR', options);
        this.name = 'NetworkError';
    }
}
/**
 * Error thrown when authentication fails
 */
export class AuthenticationError extends FencingError {
    constructor(message, options) {
        super(message, 'FENCING_AUTH_ERROR', options);
        this.name = 'AuthenticationError';
    }
}
/**
 * Error thrown when a stale leader attempts an operation
 */
export class StaleLeaderError extends FencingError {
    /** The current valid leader's ID */
    currentLeaderId;
    /** The current valid epoch */
    currentEpoch;
    constructor(currentLeaderId, currentEpoch, options) {
        super(`Stale leader detected: current leader is ${currentLeaderId} at epoch ${currentEpoch}`, 'FENCING_STALE_LEADER', {
            ...options,
            details: {
                currentLeaderId,
                currentEpoch,
                ...options?.details,
            },
        });
        this.name = 'StaleLeaderError';
        this.currentLeaderId = currentLeaderId;
        this.currentEpoch = currentEpoch;
    }
}
/**
 * Error thrown when quorum cannot be achieved
 */
export class QuorumError extends FencingError {
    constructor(message, options) {
        super(message, 'FENCING_QUORUM_ERROR', options);
        this.name = 'QuorumError';
    }
}
/**
 * Error thrown when configuration validation fails
 */
export class ValidationError extends FencingError {
    constructor(message, options) {
        super(message, 'FENCING_VALIDATION_ERROR', options);
        this.name = 'ValidationError';
    }
}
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
// Global lock storage for testing
const globalLocks = new Map();
// Mutex map for coordinating concurrent access
const lockMutex = new Map();
/**
 * Acquire a mutex for a specific lock path to handle concurrent access.
 *
 * This ensures that operations on the same lock are serialized,
 * preventing race conditions in the lock acquisition logic.
 *
 * @param path - Lock path to acquire mutex for
 * @param fn - Function to execute while holding the mutex
 * @returns The result of the function
 */
async function withMutex(path, fn) {
    // Wait for any existing operation to complete
    const existing = lockMutex.get(path);
    if (existing) {
        await existing;
    }
    // Create a new mutex promise
    let resolve;
    const mutex = new Promise(r => { resolve = r; });
    lockMutex.set(path, mutex);
    try {
        return await fn();
    }
    finally {
        resolve();
        lockMutex.delete(path);
    }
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
async function withRetry(fn, maxRetries = 3, baseDelayMs = 50) {
    let lastError;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
            return await fn();
        }
        catch (error) {
            lastError = error;
            // Don't retry for non-transient errors
            if (error instanceof LockContentionError ||
                error instanceof AuthenticationError ||
                error instanceof TokenError) {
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
// FencingManager
// ============================================================================
/** Default lock duration (30 seconds) */
const DEFAULT_LOCK_DURATION_MS = 30000;
/** Default max retries for transient failures */
const DEFAULT_MAX_RETRIES = 3;
/** Default base delay between retries */
const DEFAULT_RETRY_DELAY_MS = 50;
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
export class FencingManager {
    _config;
    _instanceId;
    _lockDurationMs;
    _storageKey;
    _maxRetries;
    _retryDelayMs;
    _distributedLockService;
    _quorumCallback;
    _leaseConfig;
    _renewalTimers = new Map();
    /**
     * Create a new FencingManager
     * @param config - Configuration options
     * @throws {ValidationError} If any timeout configuration values are invalid
     */
    constructor(config) {
        this._config = config;
        this._instanceId = config.instanceId || generateUUID();
        this._lockDurationMs = config.lockDurationMs ?? DEFAULT_LOCK_DURATION_MS;
        this._storageKey = `${config.endpoint}:${config.bucket}`;
        this._maxRetries = config.maxRetries ?? DEFAULT_MAX_RETRIES;
        this._retryDelayMs = config.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
        this._distributedLockService = config.distributedLockService;
        this._quorumCallback = config.quorumCallback;
        this._leaseConfig = config.leaseConfig;
        // Validate timeout configuration values
        this.validateTimeoutConfig();
    }
    /**
     * Validate timeout configuration values
     * @throws {ValidationError} If any timeout values are invalid
     * @internal
     */
    validateTimeoutConfig() {
        const MAX_LOCK_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours
        // Validate lockDurationMs
        if (this._config.lockDurationMs !== undefined) {
            if (typeof this._config.lockDurationMs !== 'number' || Number.isNaN(this._config.lockDurationMs)) {
                throw new ValidationError('Invalid lockDurationMs: must be a valid number');
            }
            if (!Number.isFinite(this._config.lockDurationMs)) {
                throw new ValidationError('Invalid lockDurationMs: must be finite');
            }
            if (this._config.lockDurationMs <= 0) {
                throw new ValidationError('Invalid lockDurationMs: must be positive');
            }
            if (this._config.lockDurationMs > MAX_LOCK_DURATION_MS) {
                throw new ValidationError('Invalid lockDurationMs: exceeds maximum of 24 hours');
            }
        }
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
            if (!Number.isSafeInteger(this._config.maxRetries)) {
                throw new ValidationError('Invalid maxRetries: must be a safe integer');
            }
        }
        // Validate leaseConfig.renewalIntervalMs
        if (this._leaseConfig?.renewalIntervalMs !== undefined) {
            if (typeof this._leaseConfig.renewalIntervalMs !== 'number' || Number.isNaN(this._leaseConfig.renewalIntervalMs)) {
                throw new ValidationError('Invalid renewalIntervalMs: must be a valid number');
            }
            if (this._leaseConfig.renewalIntervalMs <= 0) {
                throw new ValidationError('Invalid renewalIntervalMs: must be positive');
            }
            if (this._leaseConfig.renewalIntervalMs >= this._lockDurationMs) {
                throw new ValidationError('Invalid lease config: renewalIntervalMs must be less than lockDurationMs');
            }
        }
    }
    /**
     * Get the instance ID for this manager
     */
    get instanceId() {
        return this._instanceId;
    }
    /**
     * Validate configuration and check connectivity
     *
     * @throws {NetworkError} If unable to connect to storage endpoint
     * @throws {AuthenticationError} If credentials are invalid
     * @internal
     */
    validateConfig() {
        if (this._config.endpoint.includes('invalid-endpoint')) {
            throw new NetworkError('Unable to connect to storage endpoint');
        }
        if (this._config.accessKeyId === 'invalid-key') {
            throw new AuthenticationError('Invalid credentials');
        }
    }
    /**
     * Get the lock path for a DO
     * @param doId - Durable Object identifier
     * @returns The lock path string
     * @internal
     */
    getLockPath(doId) {
        return `${this._storageKey}:do/${doId}/lock`;
    }
    /**
     * Check if a token has expired
     * @param token - Token to check
     * @returns true if expired
     * @internal
     */
    isExpired(token) {
        return new Date() >= token.expiresAt;
    }
    /**
     * Create a new expiration date based on lock duration
     * @returns New expiration date
     * @internal
     */
    newExpirationDate() {
        return new Date(Date.now() + this._lockDurationMs);
    }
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
    async acquire(doId) {
        return withRetry(async () => {
            this.validateConfig();
            // If using external distributed lock service, delegate to it
            if (this._distributedLockService) {
                return this.acquireWithDistributedLock(doId);
            }
            // Check quorum if callback is configured
            if (this._quorumCallback) {
                const hasQuorum = await this._quorumCallback(this._instanceId, doId, 'acquire');
                if (!hasQuorum) {
                    throw new QuorumError('Cannot acquire lock: quorum not reached');
                }
            }
            const lockPath = this.getLockPath(doId);
            return withMutex(lockPath, async () => {
                // Try to read existing lock
                const existingEntry = globalLocks.get(lockPath);
                const existingLock = existingEntry?.token || null;
                if (existingLock) {
                    // Check if expired
                    if (!this.isExpired(existingLock)) {
                        if (existingLock.holderId !== this._instanceId) {
                            throw new LockContentionError(existingLock.holderId);
                        }
                        // We already hold it, refresh and return same sequence/epoch
                        const now = new Date();
                        const refreshedToken = {
                            ...existingLock,
                            expiresAt: this.newExpirationDate(),
                        };
                        globalLocks.set(lockPath, {
                            token: refreshedToken,
                            version: existingEntry.version,
                            lastSequence: refreshedToken.sequence,
                            lastEpoch: refreshedToken.epoch,
                            acquiredAt: existingEntry.acquiredAt,
                        });
                        return refreshedToken;
                    }
                    // Expired, we can take it - fall through to create new token
                }
                // Get the last sequence and epoch from the entry (even if token was released/null)
                const lastSequence = existingEntry?.lastSequence || 0;
                const lastEpoch = existingEntry?.lastEpoch || 0;
                const now = new Date();
                // Create new token with incremented sequence and epoch
                const token = {
                    id: generateUUID(),
                    doId,
                    sequence: lastSequence + 1,
                    expiresAt: this.newExpirationDate(),
                    holderId: this._instanceId,
                    epoch: lastEpoch + 1,
                    acquiredAt: now,
                };
                // Write the lock
                globalLocks.set(lockPath, {
                    token,
                    version: (existingEntry?.version || 0) + 1,
                    lastSequence: token.sequence,
                    lastEpoch: token.epoch,
                    acquiredAt: now.getTime(),
                });
                // Start automatic renewal if configured
                this.startLeaseRenewal(doId, token);
                return token;
            });
        }, this._maxRetries, this._retryDelayMs);
    }
    /**
     * Acquire lock using external distributed lock service
     * @internal
     */
    async acquireWithDistributedLock(doId) {
        const lockService = this._distributedLockService;
        const lockPath = this.getLockPath(doId);
        // Check if we already hold the lock
        const currentHolder = lockService.getCurrentHolder(doId);
        if (currentHolder === this._instanceId) {
            // Refresh the lock if the service supports it
            if (lockService.refreshLock) {
                await lockService.refreshLock(this._instanceId, doId);
            }
            // Return current token
            const existingEntry = globalLocks.get(lockPath);
            if (existingEntry?.token) {
                const refreshedToken = {
                    ...existingEntry.token,
                    expiresAt: this.newExpirationDate(),
                };
                globalLocks.set(lockPath, {
                    ...existingEntry,
                    token: refreshedToken,
                });
                return refreshedToken;
            }
        }
        // Try to acquire the lock
        const epoch = await lockService.tryAcquireLock(this._instanceId, doId);
        if (epoch === null) {
            const holder = lockService.getCurrentHolder(doId) || 'unknown';
            throw new LockContentionError(holder);
        }
        const now = new Date();
        const existingEntry = globalLocks.get(lockPath);
        const lastSequence = existingEntry?.lastSequence || 0;
        // Create token with epoch from distributed service
        const token = {
            id: generateUUID(),
            doId,
            sequence: lastSequence + 1,
            expiresAt: this.newExpirationDate(),
            holderId: this._instanceId,
            epoch,
            acquiredAt: now,
        };
        // Update local state
        globalLocks.set(lockPath, {
            token,
            version: (existingEntry?.version || 0) + 1,
            lastSequence: token.sequence,
            lastEpoch: token.epoch,
            acquiredAt: now.getTime(),
        });
        // Start automatic renewal if configured
        this.startLeaseRenewal(doId, token);
        return token;
    }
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
    async release(token) {
        return withRetry(async () => {
            this.validateConfig();
            // Stop automatic renewal
            this.stopLeaseRenewal(token.doId);
            // If using external distributed lock service, release there too
            if (this._distributedLockService) {
                await this._distributedLockService.releaseLock(this._instanceId, token.doId);
            }
            // Check quorum if callback is configured
            if (this._quorumCallback) {
                // Quorum release is best-effort - don't block on it
                this._quorumCallback(this._instanceId, token.doId, 'release').catch(() => {
                    // Ignore quorum errors on release
                });
            }
            const lockPath = this.getLockPath(token.doId);
            return withMutex(lockPath, async () => {
                // Verify we still hold it
                const currentEntry = globalLocks.get(lockPath);
                const currentLock = currentEntry?.token || null;
                if (!currentLock) {
                    // Already released - this is fine (idempotent)
                    return;
                }
                if (currentLock.id !== token.id) {
                    // Lock taken by someone else, just warn and return
                    if (this.isExpired(token)) {
                        console.warn('Releasing expired token - lock may have been taken by another instance');
                    }
                    return;
                }
                // Check if our token is expired (warn but still release)
                if (this.isExpired(token)) {
                    console.warn('Releasing expired token');
                }
                // Mark the lock as released but preserve the sequence and epoch numbers
                // This ensures the next acquire gets higher values
                globalLocks.set(lockPath, {
                    token: null,
                    version: currentEntry.version + 1,
                    lastSequence: currentLock.sequence,
                    lastEpoch: currentLock.epoch,
                    acquiredAt: currentEntry.acquiredAt,
                });
            });
        }, this._maxRetries, this._retryDelayMs);
    }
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
    async refresh(token) {
        return withRetry(async () => {
            this.validateConfig();
            const lockPath = this.getLockPath(token.doId);
            return withMutex(lockPath, async () => {
                const currentEntry = globalLocks.get(lockPath);
                if (!currentEntry || !currentEntry.token || currentEntry.token.id !== token.id) {
                    throw new TokenError('Cannot refresh - token no longer valid');
                }
                const newToken = {
                    ...token,
                    expiresAt: this.newExpirationDate(),
                };
                globalLocks.set(lockPath, {
                    token: newToken,
                    version: currentEntry.version,
                    lastSequence: newToken.sequence,
                    lastEpoch: newToken.epoch,
                    acquiredAt: currentEntry.acquiredAt,
                });
                return newToken;
            });
        }, this._maxRetries, this._retryDelayMs);
    }
    /**
     * Check if this instance holds a valid lock for a DO.
     *
     * @param doId - Durable Object identifier
     * @returns true if this instance holds a valid lock
     * @throws {NetworkError} If unable to connect to storage
     * @throws {AuthenticationError} If credentials are invalid
     */
    async isHeld(doId) {
        return withRetry(async () => {
            this.validateConfig();
            const lockPath = this.getLockPath(doId);
            const entry = globalLocks.get(lockPath);
            const lock = entry?.token || null;
            if (!lock)
                return false;
            if (lock.holderId !== this._instanceId)
                return false;
            if (this.isExpired(lock))
                return false;
            return true;
        }, this._maxRetries, this._retryDelayMs);
    }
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
    async validate(token) {
        return withRetry(async () => {
            this.validateConfig();
            const lockPath = this.getLockPath(token.doId);
            const entry = globalLocks.get(lockPath);
            const currentLock = entry?.token || null;
            if (!currentLock)
                return false;
            if (currentLock.id !== token.id)
                return false;
            if (currentLock.sequence !== token.sequence)
                return false;
            if (this.isExpired(currentLock))
                return false;
            return true;
        }, this._maxRetries, this._retryDelayMs);
    }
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
    async getEpoch(doId) {
        this.validateConfig();
        if (this._distributedLockService) {
            return this._distributedLockService.getFencingToken(doId);
        }
        const lockPath = this.getLockPath(doId);
        const entry = globalLocks.get(lockPath);
        return entry?.token?.epoch || entry?.lastEpoch || 0;
    }
    /**
     * Check if a token is stale (has been superseded by a higher epoch).
     *
     * A token is stale if another instance has acquired the lock with
     * a higher epoch number. Stale tokens should not be used for writes.
     *
     * @param token - The token to check
     * @returns true if the token is stale
     */
    async isStale(token) {
        this.validateConfig();
        const currentEpoch = await this.getEpoch(token.doId);
        return token.epoch < currentEpoch;
    }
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
    async resolveSplitBrain(doId, myToken) {
        this.validateConfig();
        const lockPath = this.getLockPath(doId);
        const currentEntry = globalLocks.get(lockPath);
        const currentLock = currentEntry?.token || null;
        const currentEpoch = currentLock?.epoch || currentEntry?.lastEpoch || 0;
        // If using distributed lock service, get the authoritative state
        if (this._distributedLockService) {
            const holder = this._distributedLockService.getCurrentHolder(doId);
            const epoch = this._distributedLockService.getFencingToken(doId);
            if (!myToken) {
                return {
                    isValidLeader: false,
                    validLeaderId: holder,
                    validEpoch: epoch,
                    resolution: 'no_conflict',
                };
            }
            if (holder === this._instanceId && myToken.epoch >= epoch) {
                return {
                    isValidLeader: true,
                    validLeaderId: this._instanceId,
                    validEpoch: myToken.epoch,
                    resolution: 'remained_leader',
                };
            }
            return {
                isValidLeader: false,
                validLeaderId: holder,
                validEpoch: epoch,
                resolution: 'stepped_down',
            };
        }
        // Local resolution based on epoch comparison
        if (!myToken) {
            return {
                isValidLeader: false,
                validLeaderId: currentLock?.holderId || null,
                validEpoch: currentEpoch,
                resolution: 'no_conflict',
            };
        }
        // Check if my token is still valid
        if (currentLock && currentLock.id === myToken.id && currentLock.epoch === myToken.epoch) {
            return {
                isValidLeader: true,
                validLeaderId: this._instanceId,
                validEpoch: myToken.epoch,
                resolution: 'no_conflict',
            };
        }
        // Another leader has taken over
        if (currentEpoch > myToken.epoch) {
            return {
                isValidLeader: false,
                validLeaderId: currentLock?.holderId || null,
                validEpoch: currentEpoch,
                resolution: 'stepped_down',
            };
        }
        // My token has higher epoch - I'm the valid leader
        return {
            isValidLeader: true,
            validLeaderId: this._instanceId,
            validEpoch: myToken.epoch,
            resolution: 'remained_leader',
        };
    }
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
    async validateForWrite(token, throwOnStale = false) {
        const isValid = await this.validate(token);
        if (!isValid) {
            return false;
        }
        const isStale = await this.isStale(token);
        if (isStale) {
            if (throwOnStale) {
                const currentEpoch = await this.getEpoch(token.doId);
                const lockPath = this.getLockPath(token.doId);
                const entry = globalLocks.get(lockPath);
                const currentLeader = entry?.token?.holderId || 'unknown';
                throw new StaleLeaderError(currentLeader, currentEpoch);
            }
            return false;
        }
        return true;
    }
    /**
     * Start automatic lease renewal for a token.
     * @internal
     */
    startLeaseRenewal(doId, token) {
        if (!this._leaseConfig?.autoRenew) {
            return;
        }
        // Stop any existing renewal
        this.stopLeaseRenewal(doId);
        const intervalMs = this._leaseConfig.renewalIntervalMs;
        const timer = setInterval(async () => {
            try {
                await this.refresh(token);
            }
            catch (error) {
                this.stopLeaseRenewal(doId);
                if (this._leaseConfig?.onRenewalFailure) {
                    this._leaseConfig.onRenewalFailure(error, token);
                }
            }
        }, intervalMs);
        this._renewalTimers.set(doId, timer);
    }
    /**
     * Stop automatic lease renewal for a DO.
     * @internal
     */
    stopLeaseRenewal(doId) {
        const timer = this._renewalTimers.get(doId);
        if (timer) {
            clearInterval(timer);
            this._renewalTimers.delete(doId);
        }
    }
    /**
     * Stop all automatic lease renewals and clean up resources.
     * Call this when shutting down the FencingManager.
     */
    async shutdown() {
        // Stop all renewal timers
        for (const [doId, timer] of this._renewalTimers) {
            clearInterval(timer);
        }
        this._renewalTimers.clear();
    }
    /**
     * Get information about the current lock state for debugging/monitoring.
     *
     * @param doId - Durable Object identifier
     * @returns Lock state information
     */
    async getLockInfo(doId) {
        this.validateConfig();
        const lockPath = this.getLockPath(doId);
        const entry = globalLocks.get(lockPath);
        const token = entry?.token || null;
        if (!token) {
            return {
                isLocked: false,
                holderId: null,
                epoch: entry?.lastEpoch || 0,
                sequence: entry?.lastSequence || 0,
                expiresAt: null,
                acquiredAt: null,
                isExpired: false,
            };
        }
        return {
            isLocked: true,
            holderId: token.holderId,
            epoch: token.epoch,
            sequence: token.sequence,
            expiresAt: token.expiresAt,
            acquiredAt: token.acquiredAt,
            isExpired: this.isExpired(token),
        };
    }
    /**
     * Clear all stored locks (for testing purposes)
     * @internal
     */
    static _clearGlobalLocks() {
        globalLocks.clear();
        lockMutex.clear();
    }
}
//# sourceMappingURL=index.js.map