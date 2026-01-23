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
import type { DurableObjectState, DurableObjectStorage, DurableObjectId, WebSocket as CFWebSocket, WebSocketRequestResponsePair } from '@cloudflare/workers-types';
import type { IcebergAdapter } from '../iceberg/index.js';
/**
 * Error thrown when configuration validation fails
 */
export declare class ValidationError extends Error {
    /** Error code for programmatic handling */
    readonly code: string;
    constructor(message: string);
}
export { DoSQLStorage, createDoSQLStorage, type DoSQLStorageOptions } from './dosql-backend.js';
export { serialize, deserialize, checkCircularReferences, type TypedValue } from './serialization.js';
export { MinimalSQLEngine, type TableColumn, type Table, type SqlExecResult } from './minimal-sql-engine.js';
export { createDoSQLPersistenceAdapter, type DoSQLPersistenceAdapter } from './persistence-adapter.js';
export { SQLInjectionValidator, sqlInjectionValidator } from './sql-injection-validator.js';
/**
 * Configuration options for StatelessDOState
 */
export interface StatelessDOStateOptions {
    /** Unique identifier for this DO instance */
    id: string;
    /** Iceberg adapter for state persistence */
    iceberg: IcebergAdapter;
    /** Enable automatic checkpointing to Iceberg (default: false) */
    autoCheckpoint?: boolean;
    /** Interval between auto-checkpoints in milliseconds (default: 60000) */
    checkpointIntervalMs?: number;
    /** Minimum changes before triggering auto-checkpoint (default: 100) */
    minChangesBeforeCheckpoint?: number;
}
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
export declare class StatelessDOState implements DurableObjectState {
    private readonly _id;
    private readonly _storage;
    private readonly _iceberg;
    private _loaded;
    private _pendingPromises;
    /**
     * Props passed to the DO constructor (not supported in stateless mode)
     */
    readonly props: unknown;
    /**
     * Create a new StatelessDOState instance
     * @param options - Configuration options
     * @throws {ValidationError} If any configuration values are invalid
     */
    constructor(options: StatelessDOStateOptions);
    /**
     * Validate configuration options
     * @param options - Configuration options to validate
     * @throws {ValidationError} If any configuration values are invalid
     * @internal
     */
    private validateConfig;
    /**
     * Get the DurableObjectId for this instance
     */
    get id(): DurableObjectId;
    /**
     * Get the storage interface for key-value and SQL operations
     */
    get storage(): DurableObjectStorage;
    /**
     * Load state from the latest Iceberg snapshot.
     * This method is idempotent - subsequent calls are no-ops.
     *
     * @throws If Iceberg adapter fails to connect or read
     */
    loadFromIceberg(): Promise<void>;
    /**
     * Save current state to a new Iceberg snapshot.
     *
     * @throws If Iceberg adapter fails to write
     */
    saveToIceberg(): Promise<void>;
    waitUntil(promise: Promise<unknown>): void;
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
    flush(options?: {
        saveToIceberg?: boolean;
    }): Promise<void>;
    blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T>;
    acceptWebSocket(_ws: CFWebSocket, _tags?: string[]): void;
    getWebSockets(_tag?: string): CFWebSocket[];
    setWebSocketAutoResponse(_maybeReqResp?: WebSocketRequestResponsePair): void;
    getWebSocketAutoResponse(): WebSocketRequestResponsePair | null;
    getWebSocketAutoResponseTimestamp(_ws: CFWebSocket): Date | null;
    setHibernatableWebSocketEventTimeout(_timeout?: number): void;
    getHibernatableWebSocketEventTimeout(): number | null;
    getTags(_ws: CFWebSocket): string[];
    abort(_reason?: string): never;
}
//# sourceMappingURL=index.d.ts.map