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
import { StatelessDOState, IcebergAdapter, FencingManager, type IcebergConfig, type FencingConfig, type FencingToken, type IcebergSnapshot } from '@openflare/do';
import { WorkerdManager, type WorkerdManagerOptions, type WorkerdConfig, type WorkerdProcess } from '@openflare/api';
import { MemoryMonitor, type MemoryMonitorConfig, type MemoryMetrics, type MemoryPressure } from './memory-monitor.js';
import { OpenFlareError, type OpenFlareErrorOptions } from '@openflare/errors';
/**
 * Memory configuration for the runtime
 */
export interface MemoryConfig extends MemoryMonitorConfig {
    /** Whether memory monitoring is enabled (default: true) */
    enabled?: boolean;
    /** Graceful degradation settings */
    degradation?: {
        /** Whether to enable graceful degradation (default: true) */
        enabled?: boolean;
        /** Scale checkpoint frequency under pressure (default: true) */
        checkpointScaling?: boolean;
    };
}
/**
 * Configuration for the OpenFlare runtime
 */
export interface RuntimeConfig {
    /** Unique identifier for this runtime instance */
    instanceId?: string;
    /** Iceberg storage configuration */
    iceberg: IcebergConfig;
    /** Fencing/distributed lock configuration */
    fencing?: Omit<FencingConfig, 'endpoint' | 'bucket' | 'accessKeyId' | 'secretAccessKey'>;
    /** Workerd process management configuration */
    workerd?: WorkerdManagerOptions;
    /** Memory monitoring configuration */
    memory?: MemoryConfig;
    /** Observability provider for metrics, tracing, and logging */
    observability?: unknown;
    /** Whether to automatically acquire locks on DO access (default: true) */
    autoAcquireLock?: boolean;
    /** Whether to automatically persist state on shutdown (default: true) */
    autoPersist?: boolean;
    /** Checkpoint interval for state persistence in ms (default: 60000) */
    checkpointIntervalMs?: number;
}
/**
 * State for a managed Durable Object instance
 */
export interface ManagedDOInstance {
    /** Unique DO identifier */
    id: string;
    /** Class name of the DO */
    className: string;
    /** Stateless DO state wrapper */
    state: StatelessDOState;
    /** Current fencing token (if lock is held) */
    fencingToken: FencingToken | null;
    /** Whether state has been loaded from Iceberg */
    loaded: boolean;
    /** Whether there are uncommitted changes */
    dirty: boolean;
    /** Last checkpoint timestamp */
    lastCheckpoint: Date | null;
}
/**
 * Result of a DO method invocation
 */
export interface InvocationResult<T = unknown> {
    /** The return value from the method */
    result: T;
    /** Whether state was persisted after invocation */
    persisted: boolean;
    /** Current fencing epoch */
    epoch: number;
}
/**
 * Runtime lifecycle events
 */
export type RuntimeEvent = 'initialized' | 'do:created' | 'do:loaded' | 'do:saved' | 'do:destroyed' | 'lock:acquired' | 'lock:released' | 'lock:contention' | 'workerd:spawned' | 'workerd:stopped' | 'checkpoint' | 'memory:warning' | 'memory:critical' | 'memory:evicted' | 'error' | 'shutdown';
/**
 * Event handler for runtime events
 */
export type RuntimeEventHandler = (event: RuntimeEvent, data?: unknown) => void;
/**
 * Base error class for runtime errors
 */
export declare class RuntimeError extends OpenFlareError {
    constructor(message: string, code: string, options?: OpenFlareErrorOptions);
}
/**
 * Error thrown when a DO is not found
 */
export declare class DONotFoundError extends RuntimeError {
    readonly doId: string;
    constructor(doId: string, options?: OpenFlareErrorOptions);
}
/**
 * Error thrown when the runtime is not initialized
 */
export declare class NotInitializedError extends RuntimeError {
    constructor(options?: OpenFlareErrorOptions);
}
/**
 * Error thrown when state persistence fails
 */
export declare class PersistenceError extends RuntimeError {
    constructor(message: string, cause?: Error, options?: OpenFlareErrorOptions);
}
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
export declare class OpenFlareRuntime {
    private readonly _config;
    private readonly _iceberg;
    private readonly _fencing;
    private readonly _workerd;
    private readonly _instances;
    private readonly _eventHandlers;
    private _initialized;
    private _checkpointTimer;
    private readonly _memoryMonitor;
    _checkpointIntervalMs: number;
    private readonly _observability;
    /**
     * Create a new OpenFlareRuntime
     * @param config - Runtime configuration
     */
    constructor(config: RuntimeConfig);
    /**
     * Get the instance ID for this runtime
     */
    get instanceId(): string;
    /**
     * Check if the runtime is initialized
     */
    get isInitialized(): boolean;
    /**
     * Get the Iceberg adapter (for advanced usage)
     */
    get iceberg(): IcebergAdapter;
    /**
     * Get the Fencing manager (for advanced usage)
     */
    get fencing(): FencingManager;
    /**
     * Get the Workerd manager (for advanced usage)
     */
    get workerd(): WorkerdManager | null;
    /**
     * Get the Memory Monitor (for advanced usage)
     */
    get memoryMonitor(): MemoryMonitor | null;
    /**
     * Get the observability provider (for advanced usage)
     */
    get observability(): unknown;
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
    initialize(): Promise<void>;
    /**
     * Subscribe to runtime events
     *
     * @param handler - Event handler function
     * @returns Unsubscribe function
     */
    on(handler: RuntimeEventHandler): () => void;
    /**
     * Emit an event to all handlers
     * @internal
     */
    private emit;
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
    getOrCreate(id: string, className: string): Promise<ManagedDOInstance>;
    /**
     * Record metrics if observability provider is configured
     * @internal
     */
    private recordMetrics;
    /**
     * Get an existing managed DO instance.
     *
     * @param id - The DO identifier
     * @returns The managed instance, or undefined if not found
     */
    get(id: string): ManagedDOInstance | undefined;
    /**
     * Check if a DO instance is managed by this runtime.
     *
     * @param id - The DO identifier
     * @returns true if the DO is managed
     */
    has(id: string): boolean;
    /**
     * List all managed DO instances.
     *
     * @returns Array of managed instances
     */
    list(): ManagedDOInstance[];
    /**
     * Persist state for a specific DO instance.
     *
     * Creates a new Iceberg snapshot with the current state.
     *
     * @param id - The DO identifier
     * @throws {DONotFoundError} If the DO is not managed
     * @throws {PersistenceError} If persistence fails
     */
    persist(id: string): Promise<IcebergSnapshot>;
    /**
     * Checkpoint all dirty DO instances.
     *
     * This is called automatically based on checkpointIntervalMs config.
     *
     * @returns Number of instances checkpointed
     */
    checkpoint(): Promise<number>;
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
    invoke<T = unknown>(instance: ManagedDOInstance, method: string, args?: unknown[], options?: {
        /** Persist state after invocation (default: false) */
        persist?: boolean;
    }): Promise<InvocationResult<T>>;
    /**
     * Release a DO instance.
     *
     * Optionally persists state and releases the fencing lock.
     *
     * @param id - The DO identifier
     * @param options - Release options
     * @throws {DONotFoundError} If the DO is not managed
     */
    release(id: string, options?: {
        /** Persist state before releasing (default: true) */
        persist?: boolean;
    }): Promise<void>;
    /**
     * Spawn a workerd process with the given configuration.
     *
     * @param config - Workerd configuration
     * @returns The spawned process
     * @throws {RuntimeError} If workerd is not configured
     */
    spawnWorkerd(config: WorkerdConfig): Promise<WorkerdProcess>;
    /**
     * Stop a workerd process.
     *
     * @param processId - The process to stop
     * @throws {RuntimeError} If workerd is not configured
     */
    stopWorkerd(processId: string): Promise<void>;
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
    shutdown(options?: {
        /** Persist dirty state before shutdown (default: true) */
        persist?: boolean;
        /** Timeout in ms for shutdown operations (default: 30000) */
        timeoutMs?: number;
    }): Promise<void>;
    /**
     * Ensure the runtime is initialized
     * @throws {NotInitializedError} If not initialized
     * @internal
     */
    private ensureInitialized;
    /**
     * Handle memory pressure events
     * @internal
     */
    private handleMemoryPressure;
    /**
     * Automatically evict instances to reach eviction target
     * @internal
     */
    private autoEvict;
    /**
     * Manually evict specific instances
     * @param ids - Instance IDs to evict
     * @returns Array of successfully evicted instance IDs
     */
    evictInstances(ids: string[]): Promise<string[]>;
    /**
     * Evict instances to reach a target memory usage
     * @param targetPercent - Target usage percentage (0-1)
     * @returns Array of evicted instance IDs
     */
    evictToTarget(targetPercent: number): Promise<string[]>;
    /**
     * Get memory metrics
     * @returns Current memory metrics, or undefined if monitoring is disabled
     */
    getMemoryMetrics(): MemoryMetrics | undefined;
    /**
     * Get runtime status including memory information
     */
    getStatus(): {
        initialized: boolean;
        instanceCount: number;
        memory?: {
            enabled: boolean;
            usagePercent: number;
            pressure: MemoryPressure;
        };
    };
    /**
     * Clear all global state (for testing only)
     * @internal
     */
    static _clearGlobalState(): void;
}
export { StatelessDOState, IcebergAdapter, FencingManager, IcebergError, FencingError, LockContentionError, StaleLeaderError, type StatelessDOStateOptions, type IcebergConfig, type FencingConfig, type FencingToken, type IcebergSnapshot, } from '@openflare/do';
export { WorkerdManager, createWorkerdConfig, type WorkerdManagerOptions, type WorkerdConfig, type WorkerdProcess, } from '@openflare/api';
export { MemoryMonitor, type MemoryMonitorConfig, type MemoryMetrics, type MemoryPressure, type SizeDistribution, type EvictionCandidate, } from './memory-monitor.js';
//# sourceMappingURL=index.d.ts.map