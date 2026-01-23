/**
 * DoSQL Persistence Adapter
 *
 * Bridges DoSQL's SnapshotManager with IcebergAdapter interface for
 * persisting key-value data to storage backends.
 *
 * @module @openflare/do/state/persistence-adapter
 */

import {
  SnapshotManager,
  buildManifest,
  type FSXBackend,
  type ManifestEntry,
} from 'dosql/fsx';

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
export function createDoSQLPersistenceAdapter(
  storage: FSXBackend
): DoSQLPersistenceAdapter {
  const snapshotManager = new SnapshotManager(storage);

  return {
    async loadLatestSnapshot(doId: string): Promise<Map<string, string> | null> {
      const snapshot = await snapshotManager.getLatestSnapshot(doId);
      if (!snapshot) return null;

      // Load the KV data from the snapshot manifest
      const kvData = new Map<string, string>();

      for (const entry of snapshot.manifest.entries) {
        // Each entry represents a KV path: kv/{key} -> value
        if (entry.path.startsWith('kv/')) {
          const key = entry.path.slice(3); // Remove 'kv/' prefix
          const data = await storage.read(entry.path);
          if (data) {
            kvData.set(key, new TextDecoder().decode(data));
          }
        }
      }

      return kvData;
    },

    async saveSnapshot(doId: string, data: Map<string, string>): Promise<void> {
      // Build manifest entries for all KV pairs
      const entries: ManifestEntry[] = [];
      const version = Date.now();

      for (const [key, value] of data) {
        const path = `kv/${key}`;
        const encoded = new TextEncoder().encode(value);

        // Write the data to storage
        await storage.write(path, encoded);

        // Create manifest entry
        entries.push({
          path,
          size: encoded.length,
          version,
          hash: '', // Simplified - in production compute hash
        });
      }

      // Create snapshot
      const manifest = buildManifest(entries);
      await snapshotManager.createSnapshot(doId, version, manifest);
    },
  };
}
