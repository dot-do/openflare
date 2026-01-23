/**
 * DoSQL Persistence Adapter
 *
 * Bridges DoSQL's SnapshotManager with IcebergAdapter interface for
 * persisting key-value data to storage backends.
 *
 * @module @openflare/do/state/persistence-adapter
 */
import { type FSXBackend } from 'dosql/fsx';
/**
 * Adapter that bridges DoSQL's SnapshotManager with IcebergAdapter interface
 */
export interface DoSQLPersistenceAdapter {
    /** Load the latest snapshot and return the KV data */
    loadLatestSnapshot(doId: string): Promise<Map<string, string> | null>;
    /** Save current KV data as a new snapshot */
    saveSnapshot(doId: string, data: Map<string, string>): Promise<void>;
}
/**
 * Create a persistence adapter using dosql's FSX backends
 */
export declare function createDoSQLPersistenceAdapter(storage: FSXBackend): DoSQLPersistenceAdapter;
//# sourceMappingURL=persistence-adapter.d.ts.map