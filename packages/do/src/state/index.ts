/**
 * StatelessDOState - Implements DurableObjectState for non-Cloudflare platforms
 *
 * Uses @dotdo/dosql for in-memory storage with Iceberg-compatible persistence:
 * - No WASM overhead (unlike sql.js ~600KB)
 * - Native FSX backends for DO storage and R2
 * - SnapshotManager for persistence
 *
 * @module @openflare/do/state
 */

import type { DurableObjectState, DurableObjectStorage, DurableObjectId, WebSocket as CFWebSocket, WebSocketRequestResponsePair } from '@cloudflare/workers-types';
import type { IcebergAdapter } from '../iceberg/index.js';
import { DoSQLStorage, createDoSQLStorage, type DoSQLStorageOptions } from './dosql-backend.js';

// Re-export dosql backend for direct usage
export { DoSQLStorage, createDoSQLStorage, type DoSQLStorageOptions } from './dosql-backend.js';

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
 * @example
 * ```typescript
 * const state = new StatelessDOState({
 *   id: 'my-do-id',
 *   iceberg: new IcebergAdapter(config),
 * });
 *
 * await state.loadFromIceberg();
 * await state.storage.put('key', 'value');
 * await state.saveToIceberg();
 * ```
 */
export class StatelessDOState implements DurableObjectState {
  private readonly _id: DurableObjectId;
  private readonly _storage: DoSQLStorage;
  private readonly _iceberg: IcebergAdapter;
  private _loaded: boolean = false;
  private _pendingPromises: Promise<unknown>[] = [];

  /**
   * Props passed to the DO constructor (not supported in stateless mode)
   */
  readonly props: unknown = undefined;

  /**
   * Create a new StatelessDOState instance
   * @param options - Configuration options
   */
  constructor(options: StatelessDOStateOptions) {
    const idString = options.id;
    this._id = {
      toString: () => idString,
      equals: (other) => other.toString() === idString
    } as DurableObjectId;
    this._iceberg = options.iceberg;
    this._storage = createDoSQLStorage({ id: options.id });
  }

  /**
   * Get the DurableObjectId for this instance
   */
  get id(): DurableObjectId {
    return this._id;
  }

  /**
   * Get the storage interface for key-value and SQL operations
   */
  get storage(): DurableObjectStorage {
    return this._storage as unknown as DurableObjectStorage;
  }

  /**
   * Load state from the latest Iceberg snapshot.
   * This method is idempotent - subsequent calls are no-ops.
   *
   * @throws If Iceberg adapter fails to connect or read
   */
  async loadFromIceberg(): Promise<void> {
    if (this._loaded) return;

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
  async saveToIceberg(): Promise<void> {
    // DoSQL backend handles persistence via FSX backends
    await this._storage.save();
  }

  // DurableObjectState interface methods
  waitUntil(promise: Promise<unknown>): void {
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
  async flush(options?: { saveToIceberg?: boolean }): Promise<void> {
    // Wait for all pending promises
    await Promise.all(this._pendingPromises);

    // Optionally save to Iceberg
    if (options?.saveToIceberg !== false) {
      await this.saveToIceberg();
    }

    // Clear pending promises
    this._pendingPromises = [];
  }

  blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T> {
    // In single-instance mode, just execute
    return callback();
  }

  // Hibernation API stubs (not supported outside Cloudflare)
  acceptWebSocket(_ws: CFWebSocket, _tags?: string[]): void {
    throw new Error('WebSocket hibernation not supported outside Cloudflare');
  }

  getWebSockets(_tag?: string): CFWebSocket[] {
    return [];
  }

  setWebSocketAutoResponse(_maybeReqResp?: WebSocketRequestResponsePair): void {
    // No-op
  }

  getWebSocketAutoResponse(): WebSocketRequestResponsePair | null {
    return null;
  }

  getWebSocketAutoResponseTimestamp(_ws: CFWebSocket): Date | null {
    return null;
  }

  setHibernatableWebSocketEventTimeout(_timeout?: number): void {
    // No-op
  }

  getHibernatableWebSocketEventTimeout(): number | null {
    return null;
  }

  getTags(_ws: CFWebSocket): string[] {
    return [];
  }

  abort(_reason?: string): never {
    throw new Error(_reason || 'DO aborted');
  }
}

