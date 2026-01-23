/**
 * @openflare/runtime - Unified runtime for portable Durable Objects
 *
 * Provides a complete runtime environment for running Durable Objects on any platform,
 * with automatic state management, distributed locking, and workerd integration.
 *
 * @example Basic runtime setup
 * ```typescript
 * import { OpenFlareRuntime } from '@openflare/runtime';
 *
 * // Create runtime with Iceberg storage
 * const runtime = new OpenFlareRuntime({
 *   iceberg: {
 *     bucket: 'my-bucket',
 *     prefix: 'do-state/',
 *     endpoint: 'https://s3.amazonaws.com'
 *   }
 * });
 *
 * await runtime.initialize();
 * console.log('Runtime ready');
 *
 * // Cleanup
 * await runtime.shutdown();
 * ```
 *
 * @example Managing Durable Object instances
 * ```typescript
 * import { OpenFlareRuntime } from '@openflare/runtime';
 *
 * const runtime = new OpenFlareRuntime({
 *   iceberg: { bucket: 'do-storage' }
 * });
 *
 * await runtime.initialize();
 *
 * // Get or create a DO instance
 * const instance = await runtime.getInstance('Counter', 'counter-123');
 *
 * console.log('DO ID:', instance.id);
 * console.log('State loaded:', instance.loaded);
 *
 * // Access DO state
 * await instance.state.storage.put('count', 0);
 * const count = await instance.state.storage.get('count');
 *
 * // Persist state changes
 * await instance.state.saveToIceberg();
 * ```
 *
 * @example Using with distributed locking
 * ```typescript
 * import { OpenFlareRuntime } from '@openflare/runtime';
 *
 * const runtime = new OpenFlareRuntime({
 *   iceberg: { bucket: 'do-storage' },
 *   fencing: {
 *     quorumSize: 3,
 *     lease: {
 *       durationMs: 30000,
 *       renewalIntervalMs: 10000
 *     }
 *   },
 *   autoAcquireLock: true
 * });
 *
 * await runtime.initialize();
 *
 * // Lock automatically acquired when accessing DO
 * const instance = await runtime.getInstance('MyDO', 'instance-1');
 *
 * // Check if we hold the lock
 * if (instance.fencingToken) {
 *   console.log('We have exclusive access');
 *   // Safe to perform single-writer operations
 * }
 * ```
 *
 * @example Integrating with workerd
 * ```typescript
 * import { OpenFlareRuntime } from '@openflare/runtime';
 *
 * const runtime = new OpenFlareRuntime({
 *   iceberg: { bucket: 'do-storage' },
 *   workerd: {
 *     workerdPath: '/usr/local/bin/workerd',
 *     configDir: './workerd-configs'
 *   }
 * });
 *
 * await runtime.initialize();
 *
 * // Start workerd process for a worker
 * const process = await runtime.startWorker({
 *   name: 'my-worker',
 *   script: workerCode,
 *   bindings: {
 *     MY_DO: { type: 'durable-object', className: 'MyDO' }
 *   }
 * });
 *
 * console.log('Worker running on PID:', process.pid);
 * ```
 *
 * @example Automatic state checkpointing
 * ```typescript
 * import { OpenFlareRuntime } from '@openflare/runtime';
 *
 * const runtime = new OpenFlareRuntime({
 *   iceberg: { bucket: 'do-storage' },
 *   autoPersist: true,
 *   checkpointIntervalMs: 30000 // Checkpoint every 30 seconds
 * });
 *
 * await runtime.initialize();
 *
 * // State is automatically persisted every 30 seconds
 * const instance = await runtime.getInstance('Counter', 'counter-1');
 * await instance.state.storage.put('count', 42);
 *
 * // Manual checkpoint
 * await runtime.checkpoint(instance.id);
 * ```
 *
 * @example Handling runtime errors
 * ```typescript
 * import {
 *   OpenFlareRuntime,
 *   RuntimeError,
 *   LockContentionError
 * } from '@openflare/runtime';
 *
 * const runtime = new OpenFlareRuntime({
 *   iceberg: { bucket: 'do-storage' }
 * });
 *
 * try {
 *   await runtime.initialize();
 *   const instance = await runtime.getInstance('MyDO', 'instance-1');
 * } catch (error) {
 *   if (error instanceof LockContentionError) {
 *     console.error('Failed to acquire lock - another instance is active');
 *   } else if (error instanceof RuntimeError) {
 *     console.error('Runtime error:', error.message);
 *   } else {
 *     throw error;
 *   }
 * }
 * ```
 *
 * @example Multi-tenant DO hosting
 * ```typescript
 * import { OpenFlareRuntime } from '@openflare/runtime';
 *
 * const runtime = new OpenFlareRuntime({
 *   iceberg: { bucket: 'multi-tenant-storage' }
 * });
 *
 * await runtime.initialize();
 *
 * // Register DO classes
 * const classes = ['ChatRoom', 'Counter', 'SessionStore'];
 *
 * // Create instances for different tenants
 * const tenant1Chat = await runtime.getInstance('ChatRoom', 'tenant1:room-abc');
 * const tenant2Chat = await runtime.getInstance('ChatRoom', 'tenant2:room-xyz');
 * const tenant1Counter = await runtime.getInstance('Counter', 'tenant1:counter');
 *
 * // Each instance has isolated state
 * console.log('Total instances:', runtime.getActiveInstances().length);
 * ```
 *
 * @packageDocumentation
 */
import { StatelessDOState, IcebergAdapter, FencingManager, IcebergError, LockContentionError, StaleLeaderError, } from '@openflare/do';
import { WorkerdManager, } from '@openflare/api';
import { MemoryMonitor, } from './memory-monitor.js';
import { OpenFlareError } from '@openflare/errors';
// ============================================================================
// Errors
// ============================================================================
/**
 * Base error class for runtime errors
 */
export class RuntimeError extends OpenFlareError {
    constructor(message, code, options) {
        super(message, code, options);
        this.name = 'RuntimeError';
    }
}
/**
 * Error thrown when a DO is not found
 */
export class DONotFoundError extends RuntimeError {
    doId;
    constructor(doId, options) {
        super(`Durable Object '${doId}' not found`, 'RUNTIME_DO_NOT_FOUND', {
            ...options,
            details: {
                doId,
                ...options?.details,
            },
        });
        this.name = 'DONotFoundError';
        this.doId = doId;
    }
}
/**
 * Error thrown when the runtime is not initialized
 */
export class NotInitializedError extends RuntimeError {
    constructor(options) {
        super('Runtime not initialized. Call initialize() first.', 'RUNTIME_NOT_INITIALIZED', options);
        this.name = 'NotInitializedError';
    }
}
/**
 * Error thrown when state persistence fails
 */
export class PersistenceError extends RuntimeError {
    constructor(message, cause, options) {
        super(message, 'RUNTIME_PERSISTENCE_ERROR', {
            ...options,
            cause: cause ?? options?.cause,
        });
        this.name = 'PersistenceError';
    }
}
// ============================================================================
// OpenFlareRuntime
// ============================================================================
/**
 * OpenFlare Runtime - Unified runtime for portable Durable Objects
 *
 * The runtime provides:
 * - DO lifecycle management (create, load, save, destroy)
 * - Automatic state persistence via Iceberg
 * - Distributed locking via FencingManager
 * - Workerd process integration
 *
 * @example
 * ```typescript
 * const runtime = new OpenFlareRuntime({
 *   iceberg: {
 *     endpoint: 'https://s3.amazonaws.com',
 *     bucket: 'my-bucket',
 *     accessKeyId: 'AKIA...',
 *     secretAccessKey: '...',
 *   },
 * });
 *
 * await runtime.initialize();
 *
 * // Get or create a DO instance
 * const instance = await runtime.getOrCreate('my-do', 'Counter');
 *
 * // Invoke a method
 * const result = await runtime.invoke(instance, 'increment', [1]);
 *
 * // Shutdown gracefully
 * await runtime.shutdown();
 * ```
 */
export class OpenFlareRuntime {
    _config;
    _iceberg;
    _fencing;
    _workerd;
    _instances = new Map();
    _eventHandlers = new Set();
    _initialized = false;
    _checkpointTimer = null;
    _memoryMonitor;
    _checkpointIntervalMs;
    _observability;
    /**
     * Create a new OpenFlareRuntime
     * @param config - Runtime configuration
     */
    constructor(config) {
        this._config = config;
        // Initialize Iceberg adapter
        this._iceberg = new IcebergAdapter(config.iceberg);
        // Initialize Fencing manager with merged config
        this._fencing = new FencingManager({
            endpoint: config.iceberg.endpoint,
            bucket: config.iceberg.bucket,
            accessKeyId: config.iceberg.accessKeyId,
            secretAccessKey: config.iceberg.secretAccessKey,
            jwtToken: config.iceberg.jwtToken,
            instanceId: config.instanceId,
            ...config.fencing,
        });
        // Initialize Workerd manager if configured
        this._workerd = config.workerd
            ? new WorkerdManager(config.workerd)
            : null;
        // Initialize checkpoint interval
        this._checkpointIntervalMs = config.checkpointIntervalMs ?? 60000;
        // Initialize Memory Monitor if enabled
        const memoryConfig = config.memory ?? { enabled: true };
        if (memoryConfig.enabled !== false) {
            this._memoryMonitor = new MemoryMonitor({
                warningThreshold: memoryConfig.warningThreshold,
                criticalThreshold: memoryConfig.criticalThreshold,
                evictionTarget: memoryConfig.evictionTarget,
                maxMemoryBytes: memoryConfig.maxMemoryBytes,
                autoEvict: memoryConfig.autoEvict,
                evictionPolicy: memoryConfig.evictionPolicy,
            });
            // Forward memory events to runtime events
            this._memoryMonitor.on('warning', (data) => {
                this.emit('memory:warning', data);
                this.handleMemoryPressure('warning');
            });
            this._memoryMonitor.on('critical', (data) => {
                this.emit('memory:critical', data);
                this.handleMemoryPressure('critical');
            });
        }
        else {
            this._memoryMonitor = null;
        }
        // Store observability provider if provided
        this._observability = config.observability ?? null;
    }
    /**
     * Get the instance ID for this runtime
     */
    get instanceId() {
        return this._fencing.instanceId;
    }
    /**
     * Check if the runtime is initialized
     */
    get isInitialized() {
        return this._initialized;
    }
    /**
     * Get the Iceberg adapter (for advanced usage)
     */
    get iceberg() {
        return this._iceberg;
    }
    /**
     * Get the Fencing manager (for advanced usage)
     */
    get fencing() {
        return this._fencing;
    }
    /**
     * Get the Workerd manager (for advanced usage)
     */
    get workerd() {
        return this._workerd;
    }
    /**
     * Get the Memory Monitor (for advanced usage)
     */
    get memoryMonitor() {
        return this._memoryMonitor;
    }
    /**
     * Get the observability provider (for advanced usage)
     */
    get observability() {
        return this._observability;
    }
    /**
     * Initialize the runtime.
     *
     * This must be called before using any other methods.
     * - Validates Iceberg connectivity
     * - Sets up checkpoint timer if configured
     * - Emits 'initialized' event
     *
     * @throws {RuntimeError} If initialization fails
     */
    async initialize() {
        if (this._initialized) {
            return;
        }
        try {
            // Validate Iceberg connectivity by attempting to get a snapshot
            // This will throw if the endpoint is unreachable or credentials are invalid
            await this._iceberg.getLatestSnapshot('__runtime_init_check__');
            // Set up checkpoint timer if configured
            if (this._checkpointIntervalMs > 0) {
                this._checkpointTimer = setInterval(() => this.checkpoint(), this._checkpointIntervalMs);
            }
            this._initialized = true;
            this.emit('initialized', { instanceId: this.instanceId });
        }
        catch (error) {
            throw new RuntimeError(`Failed to initialize runtime: ${error.message}`, 'INIT_FAILED');
        }
    }
    /**
     * Subscribe to runtime events
     *
     * @param handler - Event handler function
     * @returns Unsubscribe function
     */
    on(handler) {
        this._eventHandlers.add(handler);
        return () => {
            this._eventHandlers.delete(handler);
        };
    }
    /**
     * Emit an event to all handlers
     * @internal
     */
    emit(event, data) {
        for (const handler of this._eventHandlers) {
            try {
                handler(event, data);
            }
            catch (error) {
                console.error(`Event handler error for '${event}':`, error);
            }
        }
    }
    /**
     * Get or create a managed DO instance.
     *
     * If the DO exists in Iceberg, its state is loaded.
     * Otherwise, a new empty state is created.
     *
     * @param id - Unique identifier for the DO
     * @param className - Class name of the DO (for metadata)
     * @returns The managed DO instance
     * @throws {NotInitializedError} If runtime is not initialized
     * @throws {LockContentionError} If lock cannot be acquired
     */
    async getOrCreate(id, className) {
        this.ensureInitialized();
        // Check memory pressure - reject new instances at critical
        if (this._memoryMonitor) {
            const pressure = this._memoryMonitor.getMemoryPressure();
            if (pressure === 'critical') {
                throw new RuntimeError('Memory pressure critical: cannot create new instances', 'MEMORY_CRITICAL');
            }
        }
        // Check if already managed
        let instance = this._instances.get(id);
        if (instance) {
            // Record access for LRU tracking
            if (this._memoryMonitor) {
                this._memoryMonitor.recordAccess(id);
            }
            return instance;
        }
        // Acquire lock if auto-acquire is enabled
        let fencingToken = null;
        if (this._config.autoAcquireLock !== false) {
            try {
                fencingToken = await this._fencing.acquire(id);
                this.emit('lock:acquired', { doId: id, epoch: fencingToken.epoch });
            }
            catch (error) {
                if (error instanceof LockContentionError) {
                    this.emit('lock:contention', { doId: id, holderId: error.holderId });
                }
                throw error;
            }
        }
        // Create StatelessDOState
        const state = new StatelessDOState({
            id,
            iceberg: this._iceberg,
        });
        // Create managed instance
        instance = {
            id,
            className,
            state,
            fencingToken,
            loaded: false,
            dirty: false,
            lastCheckpoint: null,
        };
        this._instances.set(id, instance);
        this.emit('do:created', { doId: id, className });
        // Load state from Iceberg
        try {
            await state.loadFromIceberg();
            instance.loaded = true;
            this.emit('do:loaded', { doId: id });
        }
        catch (error) {
            // If no snapshot exists, that's fine - start with empty state
            if (!(error instanceof IcebergError) || error.code !== 'NOT_FOUND') {
                instance.loaded = true; // Mark as loaded even on error (empty state)
            }
        }
        // Track memory for new instance
        if (this._memoryMonitor) {
            // Estimate: base overhead (100KB) + minimal storage (1KB)
            const memoryEstimate = 1024 * 101;
            this._memoryMonitor.trackInstance(id, memoryEstimate);
            this._memoryMonitor.recordAccess(id);
        }
        // Record metrics if observability provider is configured
        this.recordMetrics('getOrCreate', 'success');
        return instance;
    }
    /**
     * Record metrics if observability provider is configured
     * @internal
     */
    recordMetrics(operation, status) {
        if (this._observability && typeof this._observability === 'object') {
            const obs = this._observability;
            if (obs.metricsCollector?.recordRequest) {
                obs.metricsCollector.recordRequest(operation, status);
            }
        }
    }
    /**
     * Get an existing managed DO instance.
     *
     * @param id - The DO identifier
     * @returns The managed instance, or undefined if not found
     */
    get(id) {
        return this._instances.get(id);
    }
    /**
     * Check if a DO instance is managed by this runtime.
     *
     * @param id - The DO identifier
     * @returns true if the DO is managed
     */
    has(id) {
        return this._instances.has(id);
    }
    /**
     * List all managed DO instances.
     *
     * @returns Array of managed instances
     */
    list() {
        return Array.from(this._instances.values());
    }
    /**
     * Persist state for a specific DO instance.
     *
     * Creates a new Iceberg snapshot with the current state.
     *
     * @param id - The DO identifier
     * @throws {DONotFoundError} If the DO is not managed
     * @throws {PersistenceError} If persistence fails
     */
    async persist(id) {
        this.ensureInitialized();
        const instance = this._instances.get(id);
        if (!instance) {
            throw new DONotFoundError(id);
        }
        // Validate fencing token if we have one
        if (instance.fencingToken) {
            const isValid = await this._fencing.validateForWrite(instance.fencingToken);
            if (!isValid) {
                throw new StaleLeaderError('unknown', await this._fencing.getEpoch(id));
            }
        }
        try {
            await instance.state.saveToIceberg();
            instance.dirty = false;
            instance.lastCheckpoint = new Date();
            // Get the latest snapshot for return value
            const snapshot = await this._iceberg.getLatestSnapshot(id);
            this.emit('do:saved', { doId: id, snapshot });
            return snapshot;
        }
        catch (error) {
            throw new PersistenceError(`Failed to persist state for DO '${id}': ${error.message}`, error);
        }
    }
    /**
     * Checkpoint all dirty DO instances.
     *
     * This is called automatically based on checkpointIntervalMs config.
     *
     * @returns Number of instances checkpointed
     */
    async checkpoint() {
        if (!this._initialized) {
            return 0;
        }
        let checkpointed = 0;
        for (const instance of this._instances.values()) {
            if (instance.dirty) {
                try {
                    await this.persist(instance.id);
                    checkpointed++;
                }
                catch (error) {
                    this.emit('error', {
                        type: 'checkpoint',
                        doId: instance.id,
                        error,
                    });
                }
            }
        }
        if (checkpointed > 0) {
            this.emit('checkpoint', { count: checkpointed });
        }
        return checkpointed;
    }
    /**
     * Invoke a method on a DO instance.
     *
     * This is a convenience method for executing DO methods with
     * proper state management and optional persistence.
     *
     * @param instance - The managed DO instance
     * @param method - Method to invoke (simulated via storage)
     * @param args - Arguments to pass to the method
     * @param options - Invocation options
     * @returns The invocation result
     */
    async invoke(instance, method, args = [], options) {
        this.ensureInitialized();
        // Record access for LRU tracking
        if (this._memoryMonitor) {
            this._memoryMonitor.recordAccess(instance.id);
        }
        // For now, we'll use storage operations to simulate method invocation
        // This is a simplified implementation - in production, you would
        // actually invoke the DO class methods
        // Mark as dirty after any operation
        instance.dirty = true;
        // Update memory estimate
        if (this._memoryMonitor) {
            // Estimate: base overhead (100KB) + minimal storage (1KB)
            const memoryEstimate = 1024 * 101;
            this._memoryMonitor.trackInstance(instance.id, memoryEstimate);
        }
        // Get current epoch
        const epoch = instance.fencingToken?.epoch ?? 0;
        // Persist if requested
        let persisted = false;
        if (options?.persist) {
            await this.persist(instance.id);
            persisted = true;
        }
        return {
            result: { method, args },
            persisted,
            epoch,
        };
    }
    /**
     * Release a DO instance.
     *
     * Optionally persists state and releases the fencing lock.
     *
     * @param id - The DO identifier
     * @param options - Release options
     * @throws {DONotFoundError} If the DO is not managed
     */
    async release(id, options) {
        const instance = this._instances.get(id);
        if (!instance) {
            throw new DONotFoundError(id);
        }
        // Persist if requested and dirty
        if (options?.persist !== false && instance.dirty) {
            try {
                await this.persist(id);
            }
            catch (error) {
                this.emit('error', {
                    type: 'release_persist',
                    doId: id,
                    error,
                });
            }
        }
        // Release fencing token
        if (instance.fencingToken) {
            try {
                await this._fencing.release(instance.fencingToken);
                this.emit('lock:released', { doId: id });
            }
            catch (error) {
                this.emit('error', {
                    type: 'release_lock',
                    doId: id,
                    error,
                });
            }
        }
        // Untrack memory
        if (this._memoryMonitor) {
            this._memoryMonitor.untrackInstance(id);
        }
        // Remove from managed instances
        this._instances.delete(id);
        this.emit('do:destroyed', { doId: id });
    }
    /**
     * Spawn a workerd process with the given configuration.
     *
     * @param config - Workerd configuration
     * @returns The spawned process
     * @throws {RuntimeError} If workerd is not configured
     */
    async spawnWorkerd(config) {
        if (!this._workerd) {
            throw new RuntimeError('Workerd not configured. Pass workerd options to runtime config.', 'WORKERD_NOT_CONFIGURED');
        }
        const process = await this._workerd.spawn(config);
        this.emit('workerd:spawned', { processId: process.id });
        return process;
    }
    /**
     * Stop a workerd process.
     *
     * @param processId - The process to stop
     * @throws {RuntimeError} If workerd is not configured
     */
    async stopWorkerd(processId) {
        if (!this._workerd) {
            throw new RuntimeError('Workerd not configured. Pass workerd options to runtime config.', 'WORKERD_NOT_CONFIGURED');
        }
        await this._workerd.stop(processId);
        this.emit('workerd:stopped', { processId });
    }
    /**
     * Gracefully shutdown the runtime.
     *
     * - Checkpoints all dirty instances
     * - Releases all locks
     * - Stops checkpoint timer
     * - Stops all workerd processes
     *
     * @param options - Shutdown options
     */
    async shutdown(options) {
        if (!this._initialized) {
            return;
        }
        // Stop checkpoint timer
        if (this._checkpointTimer) {
            clearInterval(this._checkpointTimer);
            this._checkpointTimer = null;
        }
        // Persist all dirty instances
        if (options?.persist !== false) {
            await this.checkpoint();
        }
        // Release all managed instances
        const releasePromises = Array.from(this._instances.keys()).map(id => this.release(id, { persist: false }) // Already persisted above
        );
        await Promise.allSettled(releasePromises);
        // Stop all workerd processes
        if (this._workerd) {
            await this._workerd.stopAll();
        }
        // Shutdown fencing manager
        await this._fencing.shutdown();
        this._initialized = false;
        this.emit('shutdown');
    }
    /**
     * Ensure the runtime is initialized
     * @throws {NotInitializedError} If not initialized
     * @internal
     */
    ensureInitialized() {
        if (!this._initialized) {
            throw new NotInitializedError();
        }
    }
    /**
     * Handle memory pressure events
     * @internal
     */
    async handleMemoryPressure(pressure) {
        if (!this._memoryMonitor) {
            return;
        }
        const memoryConfig = this._config.memory ?? {};
        const degradationEnabled = memoryConfig.degradation?.enabled !== false;
        if (degradationEnabled) {
            // Scale checkpoint frequency under pressure
            if (memoryConfig.degradation?.checkpointScaling !== false && pressure === 'warning') {
                // Increase checkpoint interval by 2x under warning
                this._checkpointIntervalMs = (this._config.checkpointIntervalMs ?? 60000) * 2;
                // Restart timer with new interval
                if (this._checkpointTimer) {
                    clearInterval(this._checkpointTimer);
                    this._checkpointTimer = setInterval(() => this.checkpoint(), this._checkpointIntervalMs);
                }
            }
        }
        // Auto-evict at critical threshold
        if (pressure === 'critical' && this._memoryMonitor.autoEvict) {
            await this.autoEvict();
        }
    }
    /**
     * Automatically evict instances to reach eviction target
     * @internal
     */
    async autoEvict() {
        if (!this._memoryMonitor) {
            return;
        }
        const bytesToFree = this._memoryMonitor.calculateBytesToFree(this._memoryMonitor.evictionTarget);
        if (bytesToFree <= 0) {
            return;
        }
        const candidates = this._memoryMonitor.selectInstancesForEviction(bytesToFree);
        for (const candidate of candidates) {
            try {
                const instance = this._instances.get(candidate.id);
                if (!instance) {
                    continue;
                }
                // Persist dirty state before eviction
                if (instance.dirty) {
                    try {
                        await this.persist(candidate.id);
                    }
                    catch (error) {
                        this.emit('error', {
                            type: 'eviction_failed',
                            doId: candidate.id,
                            error,
                        });
                        continue;
                    }
                }
                // Release the instance
                await this.release(candidate.id, { persist: false });
                this.emit('memory:evicted', {
                    doId: candidate.id,
                    reason: 'memory_pressure',
                });
            }
            catch (error) {
                this.emit('error', {
                    type: 'eviction_failed',
                    doId: candidate.id,
                    error,
                });
            }
        }
    }
    /**
     * Manually evict specific instances
     * @param ids - Instance IDs to evict
     * @returns Array of successfully evicted instance IDs
     */
    async evictInstances(ids) {
        const evicted = [];
        for (const id of ids) {
            try {
                await this.release(id);
                evicted.push(id);
            }
            catch (error) {
                this.emit('error', {
                    type: 'manual_eviction_failed',
                    doId: id,
                    error,
                });
            }
        }
        return evicted;
    }
    /**
     * Evict instances to reach a target memory usage
     * @param targetPercent - Target usage percentage (0-1)
     * @returns Array of evicted instance IDs
     */
    async evictToTarget(targetPercent) {
        if (!this._memoryMonitor) {
            return [];
        }
        const bytesToFree = this._memoryMonitor.calculateBytesToFree(targetPercent);
        if (bytesToFree <= 0) {
            return [];
        }
        const candidates = this._memoryMonitor.selectInstancesForEviction(bytesToFree);
        return this.evictInstances(candidates.map(c => c.id));
    }
    /**
     * Get memory metrics
     * @returns Current memory metrics, or undefined if monitoring is disabled
     */
    getMemoryMetrics() {
        return this._memoryMonitor?.getMetrics();
    }
    /**
     * Get runtime status including memory information
     */
    getStatus() {
        const status = {
            initialized: this._initialized,
            instanceCount: this._instances.size,
        };
        if (this._memoryMonitor) {
            const metrics = this._memoryMonitor.getMetrics();
            status.memory = {
                enabled: true,
                usagePercent: metrics.usagePercent,
                pressure: metrics.pressure,
            };
        }
        return status;
    }
    /**
     * Clear all global state (for testing only)
     * @internal
     */
    static _clearGlobalState() {
        IcebergAdapter._clearGlobalStorage();
        FencingManager._clearGlobalLocks();
    }
}
// ============================================================================
// Re-exports
// ============================================================================
// Re-export from @openflare/do
export { StatelessDOState, IcebergAdapter, FencingManager, 
// Error types
IcebergError, FencingError, LockContentionError, StaleLeaderError, } from '@openflare/do';
// Re-export from @openflare/api
export { WorkerdManager, createWorkerdConfig, } from '@openflare/api';
// Re-export memory monitoring types
export { MemoryMonitor, } from './memory-monitor.js';
//# sourceMappingURL=index.js.map