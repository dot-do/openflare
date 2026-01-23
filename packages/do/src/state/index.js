/**
 * StatelessDOState - Implements DurableObjectState for non-Cloudflare platforms
 *
 * Uses dosql for in-memory storage with Iceberg-compatible persistence:
 * - No WASM overhead (unlike sql.js ~600KB)
 * - Native FSX backends for DO storage and R2
 * - SnapshotManager for persistence
 *
 * @module @openflare/do/state
 */
import { createDoSQLStorage } from './dosql-backend.js';
// ============================================================================
// Error Types
// ============================================================================
/**
 * Error thrown when configuration validation fails
 */
export class ValidationError extends Error {
    /** Error code for programmatic handling */
    code = 'VALIDATION_ERROR';
    constructor(message) {
        super(message);
        this.name = 'ValidationError';
    }
}
// Re-export dosql backend for direct usage
export { DoSQLStorage, createDoSQLStorage } from './dosql-backend.js';
// Re-export modular components for advanced usage
export { serialize, deserialize, checkCircularReferences } from './serialization.js';
export { MinimalSQLEngine } from './minimal-sql-engine.js';
export { createDoSQLPersistenceAdapter } from './persistence-adapter.js';
export { SQLInjectionValidator, sqlInjectionValidator } from './sql-injection-validator.js';
/**
 * Stateless implementation of DurableObjectState that works on any platform.
 *
 * Lifecycle:
 * 1. On cold start, call `loadFromIceberg()` to restore state
 * 2. During execution, state is maintained in-memory (dosql)
 * 3. Call `saveToIceberg()` to persist state to new Iceberg snapshot
 *
 * @example Basic usage with lifecycle management
 * ```typescript
 * import { StatelessDOState, IcebergAdapter } from '@openflare/do';
 *
 * // Create Iceberg adapter for state persistence
 * const iceberg = new IcebergAdapter({
 *   bucket: 'my-bucket',
 *   prefix: 'do-state/'
 * });
 *
 * // Create DO state instance
 * const state = new StatelessDOState({
 *   id: 'my-do-id',
 *   iceberg
 * });
 *
 * // Load persisted state on cold start
 * await state.loadFromIceberg();
 *
 * // Use DO storage operations
 * await state.storage.put('key', 'value');
 * const value = await state.storage.get('key');
 *
 * // Persist state changes
 * await state.saveToIceberg();
 * ```
 *
 * @example Implementing a Durable Object class
 * ```typescript
 * import { StatelessDOState, IcebergAdapter } from '@openflare/do';
 *
 * export class ChatRoom {
 *   state: StatelessDOState;
 *   sessions: Set<WebSocket>;
 *
 *   constructor(state: StatelessDOState, env: Env) {
 *     this.state = state;
 *     this.sessions = new Set();
 *
 *     // Load state on initialization
 *     this.state.blockConcurrencyWhile(async () => {
 *       await this.state.loadFromIceberg();
 *     });
 *   }
 *
 *   async fetch(request: Request) {
 *     // Get message count from storage
 *     const count = await this.state.storage.get<number>('messageCount') || 0;
 *
 *     // Increment counter
 *     await this.state.storage.put('messageCount', count + 1);
 *
 *     // Save state in background
 *     this.state.waitUntil(this.state.saveToIceberg());
 *
 *     return new Response(`Message #${count + 1}`);
 *   }
 * }
 * ```
 *
 * @example Using flush() for graceful shutdown
 * ```typescript
 * import { StatelessDOState } from '@openflare/do';
 *
 * class MyDO {
 *   async handleRequest(request: Request) {
 *     // Queue background work
 *     this.state.waitUntil(this.updateAnalytics());
 *     this.state.waitUntil(this.notifyWebhooks());
 *
 *     // Before responding, ensure all work completes and state persists
 *     await this.state.flush({ saveToIceberg: true });
 *
 *     return new Response('Done');
 *   }
 * }
 * ```
 *
 * @example Working with SQL storage
 * ```typescript
 * import { StatelessDOState } from '@openflare/do';
 *
 * const state = new StatelessDOState({ id: 'my-do', iceberg });
 * await state.loadFromIceberg();
 *
 * // Execute SQL for complex queries
 * await state.storage.sql.exec(`
 *   CREATE TABLE IF NOT EXISTS users (
 *     id INTEGER PRIMARY KEY,
 *     name TEXT NOT NULL,
 *     email TEXT UNIQUE
 *   )
 * `);
 *
 * // Insert data
 * await state.storage.sql.exec(
 *   'INSERT INTO users (name, email) VALUES (?, ?)',
 *   ['Alice', 'alice@example.com']
 * );
 *
 * // Query data
 * const users = await state.storage.sql.exec('SELECT * FROM users');
 * console.log(users);
 *
 * // Persist SQL state
 * await state.saveToIceberg();
 * ```
 */
export class StatelessDOState {
    _id;
    _storage;
    _iceberg;
    _loaded = false;
    _pendingPromises = [];
    /**
     * Props passed to the DO constructor (not supported in stateless mode)
     */
    props = undefined;
    /**
     * Create a new StatelessDOState instance
     * @param options - Configuration options
     * @throws {ValidationError} If any configuration values are invalid
     */
    constructor(options) {
        // Validate configuration before initializing
        this.validateConfig(options);
        const idString = options.id;
        this._id = {
            toString: () => idString,
            equals: (other) => other.toString() === idString
        };
        this._iceberg = options.iceberg;
        this._storage = createDoSQLStorage({ id: options.id });
    }
    /**
     * Validate configuration options
     * @param options - Configuration options to validate
     * @throws {ValidationError} If any configuration values are invalid
     * @internal
     */
    validateConfig(options) {
        const MIN_CHECKPOINT_INTERVAL_MS = 1000; // 1 second minimum
        // Validate checkpointIntervalMs
        if (options.checkpointIntervalMs !== undefined) {
            if (typeof options.checkpointIntervalMs !== 'number' || Number.isNaN(options.checkpointIntervalMs)) {
                throw new ValidationError('Invalid checkpointIntervalMs: must be a valid number');
            }
            if (options.checkpointIntervalMs <= 0) {
                throw new ValidationError('Invalid checkpointIntervalMs: must be positive');
            }
            if (options.checkpointIntervalMs < MIN_CHECKPOINT_INTERVAL_MS) {
                throw new ValidationError(`Checkpoint interval too small: minimum checkpointIntervalMs is ${MIN_CHECKPOINT_INTERVAL_MS}ms`);
            }
        }
    }
    /**
     * Get the DurableObjectId for this instance
     */
    get id() {
        return this._id;
    }
    /**
     * Get the storage interface for key-value and SQL operations
     */
    get storage() {
        return this._storage;
    }
    /**
     * Load state from the latest Iceberg snapshot.
     * This method is idempotent - subsequent calls are no-ops.
     *
     * @throws If Iceberg adapter fails to connect or read
     */
    async loadFromIceberg() {
        if (this._loaded)
            return;
        // DoSQL backend handles persistence internally
        await this._storage.load();
        // Also try loading from legacy Iceberg format for migration
        const doId = this._id.toString();
        const snapshot = await this._iceberg.getLatestSnapshot(doId);
        if (snapshot) {
            const data = await this._iceberg.loadSnapshotData(doId, snapshot);
            if (data && data.length > 0) {
                // Migration path: import from sql.js snapshot
                // TODO: implement migration from sql.js binary format
                console.log('[dosql] Legacy sql.js snapshot found, migration not yet implemented');
            }
        }
        this._loaded = true;
    }
    /**
     * Save current state to a new Iceberg snapshot.
     *
     * @throws If Iceberg adapter fails to write
     */
    async saveToIceberg() {
        // DoSQL backend handles persistence via FSX backends
        await this._storage.save();
    }
    // DurableObjectState interface methods
    waitUntil(promise) {
        // Track promise for graceful shutdown and flush()
        this._pendingPromises.push(promise);
        promise.catch(console.error);
    }
    /**
     * Wait for all pending promises and optionally persist state to Iceberg.
     *
     * This method is useful for graceful shutdown or ensuring all
     * waitUntil() promises complete before returning a response.
     *
     * @param options - Options for flush behavior
     * @param options.saveToIceberg - If true, also save state to Iceberg (default: true)
     * @returns Promise that resolves when all pending work is complete
     *
     * @example
     * ```typescript
     * // In a request handler
     * state.waitUntil(backgroundTask());
     * state.waitUntil(anotherBackgroundTask());
     *
     * // Before returning response, ensure all work completes
     * await state.flush();
     * ```
     */
    async flush(options) {
        // Wait for all pending promises
        await Promise.all(this._pendingPromises);
        // Optionally save to Iceberg
        if (options?.saveToIceberg !== false) {
            await this.saveToIceberg();
        }
        // Clear pending promises
        this._pendingPromises = [];
    }
    blockConcurrencyWhile(callback) {
        // In single-instance mode, just execute
        return callback();
    }
    // Hibernation API stubs (not supported outside Cloudflare)
    acceptWebSocket(_ws, _tags) {
        throw new Error('WebSocket hibernation not supported outside Cloudflare');
    }
    getWebSockets(_tag) {
        return [];
    }
    setWebSocketAutoResponse(_maybeReqResp) {
        // No-op
    }
    getWebSocketAutoResponse() {
        return null;
    }
    getWebSocketAutoResponseTimestamp(_ws) {
        return null;
    }
    setHibernatableWebSocketEventTimeout(_timeout) {
        // No-op
    }
    getHibernatableWebSocketEventTimeout() {
        return null;
    }
    getTags(_ws) {
        return [];
    }
    abort(_reason) {
        throw new Error(_reason || 'DO aborted');
    }
}
//# sourceMappingURL=index.js.map