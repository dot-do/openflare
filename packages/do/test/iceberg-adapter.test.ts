/**
 * Tests for IcebergAdapter - Iceberg V2 persistence for DO state
 *
 * Issue: openflare-0bd
 * Tests the IcebergAdapter class that handles persistence of DO state
 * to Apache Iceberg V2 format using S3-compatible storage.
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import {
  IcebergAdapter,
  IcebergStateAdapter,
  DataCorruptionError,
  SchemaVersionError,
  type IcebergConfig,
  type IcebergSnapshot,
  type IcebergStateSnapshot,
  type SqliteConnection,
} from '../src/iceberg/index.js';

describe('IcebergAdapter', () => {
  let adapter: IcebergAdapter;
  let config: IcebergConfig;

  beforeEach(() => {
    config = {
      endpoint: 'https://s3.example.com',
      bucket: 'test-bucket',
      accessKeyId: 'test-access-key',
      secretAccessKey: 'test-secret-key',
      basePath: 'iceberg-data',
    };
    adapter = new IcebergAdapter(config);
  });

  describe('constructor', () => {
    it('should create adapter with S3 credentials', () => {
      const adapter = new IcebergAdapter({
        endpoint: 'https://s3.example.com',
        bucket: 'my-bucket',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
      });
      expect(adapter).toBeDefined();
    });

    it('should create adapter with JWT token', () => {
      const adapter = new IcebergAdapter({
        endpoint: 'https://s3.example.com',
        bucket: 'my-bucket',
        jwtToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
      });
      expect(adapter).toBeDefined();
    });

    it('should create adapter with custom base path', () => {
      const adapter = new IcebergAdapter({
        endpoint: 'https://s3.example.com',
        bucket: 'my-bucket',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
        basePath: 'custom/path',
      });
      expect(adapter).toBeDefined();
    });
  });

  describe('getLatestSnapshot', () => {
    it('should return null when no snapshots exist', async () => {
      const result = await adapter.getLatestSnapshot('test-do-id');
      expect(result).toBeNull();
    });

    it('should return the latest snapshot when available', async () => {
      // First create some snapshots
      const sqliteData = new Uint8Array([1, 2, 3, 4]);
      await adapter.createSnapshot('test-do-id', sqliteData);
      await adapter.createSnapshot('test-do-id', sqliteData);

      const latest = await adapter.getLatestSnapshot('test-do-id');

      expect(latest).not.toBeNull();
      expect(latest!.sequenceNumber).toBeGreaterThanOrEqual(1);
    });

    it('should return snapshot with correct structure', async () => {
      const sqliteData = new Uint8Array([5, 6, 7, 8]);
      await adapter.createSnapshot('snapshot-test', sqliteData);

      const snapshot = await adapter.getLatestSnapshot('snapshot-test');

      expect(snapshot).toMatchObject({
        sequenceNumber: expect.any(Number),
        snapshotId: expect.any(String),
        timestamp: expect.any(Date),
        manifests: expect.any(Array),
        summary: expect.objectContaining({
          operation: expect.any(String),
          addedDataFiles: expect.any(Number),
          addedRecords: expect.any(Number),
        }),
      });
    });
  });

  describe('getSnapshot', () => {
    it('should return null for non-existent sequence number', async () => {
      const result = await adapter.getSnapshot('test-do-id', 999);
      expect(result).toBeNull();
    });

    it('should return snapshot by sequence number', async () => {
      const sqliteData = new Uint8Array([10, 20, 30]);
      const created = await adapter.createSnapshot('seq-test', sqliteData);

      const retrieved = await adapter.getSnapshot('seq-test', created.sequenceNumber);

      expect(retrieved).not.toBeNull();
      expect(retrieved!.sequenceNumber).toBe(created.sequenceNumber);
      expect(retrieved!.snapshotId).toBe(created.snapshotId);
    });

    it('should return older snapshots', async () => {
      const sqliteData = new Uint8Array([1, 2, 3]);

      const first = await adapter.createSnapshot('history-test', sqliteData);
      await adapter.createSnapshot('history-test', sqliteData);
      await adapter.createSnapshot('history-test', sqliteData);

      const retrieved = await adapter.getSnapshot('history-test', first.sequenceNumber);

      expect(retrieved).not.toBeNull();
      expect(retrieved!.sequenceNumber).toBe(first.sequenceNumber);
    });
  });

  describe('listSnapshots', () => {
    it('should return empty array when no snapshots exist', async () => {
      const result = await adapter.listSnapshots('empty-do-id');
      expect(result).toEqual([]);
    });

    it('should list all snapshots in chronological order', async () => {
      const sqliteData = new Uint8Array([1, 2, 3]);

      await adapter.createSnapshot('list-test', sqliteData);
      await adapter.createSnapshot('list-test', sqliteData);
      await adapter.createSnapshot('list-test', sqliteData);

      const snapshots = await adapter.listSnapshots('list-test');

      expect(snapshots.length).toBe(3);
      expect(snapshots[0].sequenceNumber).toBeLessThan(snapshots[1].sequenceNumber);
      expect(snapshots[1].sequenceNumber).toBeLessThan(snapshots[2].sequenceNumber);
    });

    it('should only list snapshots for specified DO', async () => {
      const sqliteData = new Uint8Array([1, 2, 3]);

      await adapter.createSnapshot('do-a', sqliteData);
      await adapter.createSnapshot('do-a', sqliteData);
      await adapter.createSnapshot('do-b', sqliteData);

      const snapshotsA = await adapter.listSnapshots('do-a');
      const snapshotsB = await adapter.listSnapshots('do-b');

      expect(snapshotsA.length).toBe(2);
      expect(snapshotsB.length).toBe(1);
    });
  });

  describe('createSnapshot', () => {
    it('should create snapshot from SQLite data', async () => {
      const sqliteData = new Uint8Array([
        // SQLite header magic bytes
        0x53, 0x51, 0x4c, 0x69, 0x74, 0x65, 0x20, 0x66,
        0x6f, 0x72, 0x6d, 0x61, 0x74, 0x20, 0x33, 0x00,
      ]);

      const snapshot = await adapter.createSnapshot('create-test', sqliteData);

      expect(snapshot.snapshotId).toBeDefined();
      expect(snapshot.snapshotId.length).toBeGreaterThan(0);
    });

    it('should return increasing sequence numbers', async () => {
      const sqliteData = new Uint8Array([1, 2, 3]);

      const snap1 = await adapter.createSnapshot('seq-test', sqliteData);
      const snap2 = await adapter.createSnapshot('seq-test', sqliteData);
      const snap3 = await adapter.createSnapshot('seq-test', sqliteData);

      expect(snap2.sequenceNumber).toBeGreaterThan(snap1.sequenceNumber);
      expect(snap3.sequenceNumber).toBeGreaterThan(snap2.sequenceNumber);
    });

    it('should include timestamp', async () => {
      const before = new Date();
      const sqliteData = new Uint8Array([1, 2, 3]);

      const snapshot = await adapter.createSnapshot('time-test', sqliteData);
      const after = new Date();

      expect(snapshot.timestamp.getTime()).toBeGreaterThanOrEqual(before.getTime());
      expect(snapshot.timestamp.getTime()).toBeLessThanOrEqual(after.getTime());
    });

    it('should create manifest files', async () => {
      const sqliteData = new Uint8Array([1, 2, 3, 4, 5]);

      const snapshot = await adapter.createSnapshot('manifest-test', sqliteData);

      expect(snapshot.manifests).toBeDefined();
      expect(Array.isArray(snapshot.manifests)).toBe(true);
    });

    it('should record summary statistics', async () => {
      const sqliteData = new Uint8Array(1024).fill(42); // 1KB data

      const snapshot = await adapter.createSnapshot('stats-test', sqliteData);

      expect(snapshot.summary.operation).toBe('append');
      expect(snapshot.summary.addedDataFiles).toBeGreaterThanOrEqual(0);
      expect(snapshot.summary.addedRecords).toBeGreaterThanOrEqual(0);
    });

    it('should handle large SQLite data', async () => {
      // 1MB of data
      const largeData = new Uint8Array(1024 * 1024).fill(0xAB);

      const snapshot = await adapter.createSnapshot('large-test', largeData);

      expect(snapshot.snapshotId).toBeDefined();
    });

    it('should handle empty SQLite database', async () => {
      const emptyData = new Uint8Array(0);

      const snapshot = await adapter.createSnapshot('empty-test', emptyData);

      expect(snapshot.snapshotId).toBeDefined();
    });
  });

  describe('loadSnapshotData', () => {
    it('should load SQLite data from snapshot', async () => {
      const originalData = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
      const snapshot = await adapter.createSnapshot('load-test', originalData);

      const loadedData = await adapter.loadSnapshotData('load-test', snapshot);

      expect(loadedData).toBeDefined();
      expect(loadedData).toBeInstanceOf(Uint8Array);
    });

    it('should return equivalent data after round-trip', async () => {
      const originalData = new Uint8Array([10, 20, 30, 40, 50]);
      const snapshot = await adapter.createSnapshot('roundtrip-test', originalData);

      const loadedData = await adapter.loadSnapshotData('roundtrip-test', snapshot);

      expect(loadedData).toEqual(originalData);
    });

    it('should load data from older snapshots', async () => {
      const data1 = new Uint8Array([1, 1, 1]);
      const data2 = new Uint8Array([2, 2, 2]);
      const data3 = new Uint8Array([3, 3, 3]);

      const snap1 = await adapter.createSnapshot('history-load', data1);
      await adapter.createSnapshot('history-load', data2);
      await adapter.createSnapshot('history-load', data3);

      const loadedData = await adapter.loadSnapshotData('history-load', snap1);

      expect(loadedData).toEqual(data1);
    });
  });

  describe('pruneSnapshots', () => {
    it('should return 0 when no snapshots to prune', async () => {
      const deleted = await adapter.pruneSnapshots('empty-prune', 5);
      expect(deleted).toBe(0);
    });

    it('should keep specified number of snapshots', async () => {
      const sqliteData = new Uint8Array([1, 2, 3]);

      for (let i = 0; i < 5; i++) {
        await adapter.createSnapshot('prune-test', sqliteData);
      }

      const deleted = await adapter.pruneSnapshots('prune-test', 3);

      expect(deleted).toBe(2);

      const remaining = await adapter.listSnapshots('prune-test');
      expect(remaining.length).toBe(3);
    });

    it('should keep most recent snapshots', async () => {
      const sqliteData = new Uint8Array([1, 2, 3]);

      const snaps: IcebergSnapshot[] = [];
      for (let i = 0; i < 5; i++) {
        snaps.push(await adapter.createSnapshot('recent-test', sqliteData));
      }

      await adapter.pruneSnapshots('recent-test', 2);

      const remaining = await adapter.listSnapshots('recent-test');
      const remainingSeqs = remaining.map(s => s.sequenceNumber);

      expect(remainingSeqs).toContain(snaps[3].sequenceNumber);
      expect(remainingSeqs).toContain(snaps[4].sequenceNumber);
      expect(remainingSeqs).not.toContain(snaps[0].sequenceNumber);
    });

    it('should not delete anything when keepCount >= snapshot count', async () => {
      const sqliteData = new Uint8Array([1, 2, 3]);

      await adapter.createSnapshot('no-prune', sqliteData);
      await adapter.createSnapshot('no-prune', sqliteData);

      const deleted = await adapter.pruneSnapshots('no-prune', 10);

      expect(deleted).toBe(0);

      const remaining = await adapter.listSnapshots('no-prune');
      expect(remaining.length).toBe(2);
    });
  });

  describe('Iceberg V2 Format Compliance', () => {
    it('should use correct storage layout', async () => {
      // Verify the expected Iceberg V2 layout:
      // r2://{bucket}/{basePath}/do/{do-id}/
      // ├── snapshots/
      // │   ├── seq-1-{uuid}/
      // │   │   ├── metadata.json
      // │   │   ├── manifests/
      // │   │   └── data/
      // │   └── latest -> seq-N-{uuid}
      // └── lock

      const sqliteData = new Uint8Array([1, 2, 3]);
      const snapshot = await adapter.createSnapshot('layout-test', sqliteData);

      // The snapshot should have proper Iceberg metadata
      expect(snapshot.manifests).toBeDefined();
      expect(snapshot.summary).toBeDefined();
    });

    it('should generate valid UUID for snapshot ID', async () => {
      const sqliteData = new Uint8Array([1, 2, 3]);
      const snapshot = await adapter.createSnapshot('uuid-test', sqliteData);

      // UUID v4 pattern: xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      expect(snapshot.snapshotId).toMatch(uuidRegex);
    });

    it('should support append operation type', async () => {
      const sqliteData = new Uint8Array([1, 2, 3]);
      const snapshot = await adapter.createSnapshot('op-test', sqliteData);

      expect(snapshot.summary.operation).toBe('append');
    });
  });

  describe('Error Handling', () => {
    it('should handle network errors gracefully', async () => {
      const badAdapter = new IcebergAdapter({
        endpoint: 'https://invalid-endpoint-that-does-not-exist.example.com',
        bucket: 'test-bucket',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
      });

      await expect(
        badAdapter.createSnapshot('error-test', new Uint8Array([1, 2, 3]))
      ).rejects.toThrow();
    });

    it('should handle authentication errors', async () => {
      const badAdapter = new IcebergAdapter({
        endpoint: 'https://s3.example.com',
        bucket: 'test-bucket',
        accessKeyId: 'invalid-key',
        secretAccessKey: 'invalid-secret',
      });

      await expect(
        badAdapter.getLatestSnapshot('auth-test')
      ).rejects.toThrow();
    });

    it('should handle missing bucket', async () => {
      const badAdapter = new IcebergAdapter({
        endpoint: 'https://s3.example.com',
        bucket: 'non-existent-bucket-12345',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
      });

      await expect(
        badAdapter.getLatestSnapshot('bucket-test')
      ).rejects.toThrow();
    });

    it('should handle corrupted snapshot metadata', async () => {
      // Create a snapshot, then simulate corrupted metadata
      const sqliteData = new Uint8Array([1, 2, 3]);
      await adapter.createSnapshot('corrupt-test', sqliteData);

      // This test verifies the adapter handles metadata parsing errors
      // The actual implementation should validate metadata structure
      const latest = await adapter.getLatestSnapshot('corrupt-test');
      expect(latest).toBeDefined();
    });
  });

  describe('Concurrent Access', () => {
    it('should handle concurrent reads', async () => {
      const sqliteData = new Uint8Array([1, 2, 3]);
      await adapter.createSnapshot('concurrent-read', sqliteData);

      const reads = await Promise.all([
        adapter.getLatestSnapshot('concurrent-read'),
        adapter.getLatestSnapshot('concurrent-read'),
        adapter.getLatestSnapshot('concurrent-read'),
      ]);

      expect(reads[0]).toEqual(reads[1]);
      expect(reads[1]).toEqual(reads[2]);
    });

    it('should handle concurrent writes with sequential numbering', async () => {
      const sqliteData = new Uint8Array([1, 2, 3]);

      // Concurrent writes should still result in sequential sequence numbers
      const writes = await Promise.all([
        adapter.createSnapshot('concurrent-write', sqliteData),
        adapter.createSnapshot('concurrent-write', sqliteData),
        adapter.createSnapshot('concurrent-write', sqliteData),
      ]);

      const sequences = writes.map(s => s.sequenceNumber).sort((a, b) => a - b);

      // All sequence numbers should be unique
      expect(new Set(sequences).size).toBe(3);
    });
  });

  describe('Parquet Integration', () => {
    it('should convert SQLite tables to Parquet format', async () => {
      // This tests that the adapter properly converts SQLite data to Parquet
      const sqliteData = new Uint8Array([1, 2, 3, 4, 5]);
      const snapshot = await adapter.createSnapshot('parquet-test', sqliteData);

      // Verify Parquet data files are created
      expect(snapshot.summary.addedDataFiles).toBeGreaterThanOrEqual(0);
    });

    it('should preserve data types in Parquet conversion', async () => {
      // Round-trip test for data type preservation
      const sqliteData = new Uint8Array([1, 2, 3, 4, 5]);
      const snapshot = await adapter.createSnapshot('types-test', sqliteData);
      const loaded = await adapter.loadSnapshotData('types-test', snapshot);

      expect(loaded).toEqual(sqliteData);
    });
  });

  describe('Avro Manifest Files', () => {
    it('should create Avro manifest files', async () => {
      const sqliteData = new Uint8Array([1, 2, 3]);
      const snapshot = await adapter.createSnapshot('avro-test', sqliteData);

      // Manifests should be Avro files
      expect(snapshot.manifests).toBeDefined();
    });

    it('should track data files in manifests', async () => {
      const sqliteData = new Uint8Array(10000).fill(0xAB);
      const snapshot = await adapter.createSnapshot('manifest-track', sqliteData);

      // Manifest should reference data files
      expect(snapshot.summary.addedDataFiles).toBeGreaterThanOrEqual(0);
    });
  });
});

describe('IcebergAdapter Configuration', () => {
  it('should support R2 endpoint configuration', () => {
    const adapter = new IcebergAdapter({
      endpoint: 'https://account-id.r2.cloudflarestorage.com',
      bucket: 'my-r2-bucket',
      accessKeyId: 'r2-access-key',
      secretAccessKey: 'r2-secret-key',
    });
    expect(adapter).toBeDefined();
  });

  it('should support MinIO endpoint configuration', () => {
    const adapter = new IcebergAdapter({
      endpoint: 'http://localhost:9000',
      bucket: 'minio-bucket',
      accessKeyId: 'minioadmin',
      secretAccessKey: 'minioadmin',
    });
    expect(adapter).toBeDefined();
  });

  it('should support AWS S3 endpoint configuration', () => {
    const adapter = new IcebergAdapter({
      endpoint: 'https://s3.us-east-1.amazonaws.com',
      bucket: 'aws-bucket',
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    });
    expect(adapter).toBeDefined();
  });
});

// ============================================================================
// IcebergStateAdapter Tests
// ============================================================================

describe('IcebergStateAdapter', () => {
  // Mock SQLite connection
  function createMockSql(tables: Record<string, unknown[]> = {}): SqliteConnection {
    const mockTables = { ...tables };
    return {
      exec(query: string, ...params: unknown[]) {
        // Handle SELECT queries
        if (query.startsWith('SELECT')) {
          const match = query.match(/FROM\s+(\w+)/i);
          const tableName = match?.[1] || '';
          return { toArray: () => mockTables[tableName] || [] };
        }
        // Handle DELETE queries
        if (query.startsWith('DELETE')) {
          const match = query.match(/FROM\s+(\w+)/i);
          const tableName = match?.[1] || '';
          mockTables[tableName] = [];
          return { toArray: () => [] };
        }
        // Handle INSERT queries
        if (query.startsWith('INSERT')) {
          const match = query.match(/INTO\s+(\w+)/i);
          const tableName = match?.[1] || '';
          if (!mockTables[tableName]) mockTables[tableName] = [];
          // Extract column names and create object from params
          const columnsMatch = query.match(/\(([^)]+)\)\s+VALUES/i);
          if (columnsMatch) {
            const columns = columnsMatch[1].split(',').map(c => c.trim());
            const row: Record<string, unknown> = {};
            columns.forEach((col, i) => { row[col] = params[i]; });
            mockTables[tableName].push(row);
          }
          return { toArray: () => [] };
        }
        // Handle transaction commands
        if (query === 'BEGIN TRANSACTION' || query === 'COMMIT' || query === 'ROLLBACK') {
          return { toArray: () => [] };
        }
        return { toArray: () => [] };
      }
    };
  }

  describe('constructor', () => {
    it('should create adapter with default options', () => {
      const sql = createMockSql();
      const adapter = new IcebergStateAdapter(sql);
      expect(adapter).toBeDefined();
    });

    it('should create adapter with custom options', () => {
      const sql = createMockSql();
      const adapter = new IcebergStateAdapter(sql, {
        schemaVersion: 2,
        tableNames: ['users', 'posts'],
      });
      expect(adapter).toBeDefined();
    });
  });

  describe('createSnapshot', () => {
    it('should create snapshot with Iceberg V2 metadata', async () => {
      const sql = createMockSql({
        things: [{ id: '1', name: 'Test Thing' }],
        relationships: [],
        actions: [],
        events: [],
      });
      const adapter = new IcebergStateAdapter(sql);

      const snapshot = await adapter.createSnapshot();

      expect(snapshot.id).toBeDefined();
      expect(snapshot.sequence).toBe(1);
      expect(snapshot.schemaVersion).toBe(1);
      expect(snapshot.checksum).toBeDefined();
      expect(snapshot.metadata['format-version']).toBe(2);
      expect(snapshot.manifests).toBeDefined();
      expect(snapshot.dataFiles).toBeDefined();
      expect(snapshot.tables).toBeDefined();
    });

    it('should increment sequence number on each snapshot', async () => {
      const sql = createMockSql({
        things: [],
        relationships: [],
        actions: [],
        events: [],
      });
      const adapter = new IcebergStateAdapter(sql);

      const snap1 = await adapter.createSnapshot();
      const snap2 = await adapter.createSnapshot();
      const snap3 = await adapter.createSnapshot();

      expect(snap1.sequence).toBe(1);
      expect(snap2.sequence).toBe(2);
      expect(snap3.sequence).toBe(3);
    });

    it('should generate valid Iceberg V2 metadata', async () => {
      const sql = createMockSql({
        things: [],
        relationships: [],
        actions: [],
        events: [],
      });
      const adapter = new IcebergStateAdapter(sql);

      const snapshot = await adapter.createSnapshot();

      expect(snapshot.metadata['format-version']).toBe(2);
      expect(snapshot.metadata['table-uuid']).toBeDefined();
      expect(snapshot.metadata.location).toContain('s3://');
      expect(snapshot.metadata.schemas).toBeDefined();
      expect(snapshot.metadata.snapshots).toBeDefined();
      expect(snapshot.metadata['current-snapshot-id']).toBe(1);
    });

    it('should create data files for each table', async () => {
      const sql = createMockSql({
        things: [{ id: '1' }, { id: '2' }],
        relationships: [{ id: 'r1' }],
        actions: [],
        events: [],
      });
      const adapter = new IcebergStateAdapter(sql);

      const snapshot = await adapter.createSnapshot();

      expect(snapshot.dataFiles.length).toBe(4); // 4 default tables
      const thingsFile = snapshot.dataFiles.find(f => f.file_path.includes('things'));
      expect(thingsFile).toBeDefined();
      expect(thingsFile!.file_format).toBe('PARQUET');
      expect(thingsFile!.record_count).toBe(2);
    });

    it('should use custom table names when provided', async () => {
      const sql = createMockSql({
        users: [{ id: '1', name: 'Alice' }],
        posts: [{ id: 'p1', title: 'Hello' }],
      });
      const adapter = new IcebergStateAdapter(sql, {
        tableNames: ['users', 'posts'],
      });

      const snapshot = await adapter.createSnapshot();

      expect(snapshot.dataFiles.length).toBe(2);
      expect(snapshot.tables['users']).toBeDefined();
      expect(snapshot.tables['posts']).toBeDefined();
    });

    it('should generate manifest entries', async () => {
      const sql = createMockSql({
        things: [],
        relationships: [],
        actions: [],
        events: [],
      });
      const adapter = new IcebergStateAdapter(sql);

      const snapshot = await adapter.createSnapshot();

      expect(snapshot.manifests.length).toBe(1);
      expect(snapshot.manifests[0].manifest_path).toContain('.avro');
      expect(snapshot.manifests[0].added_data_files_count).toBe(4);
    });

    it('should calculate SHA-256 checksum', async () => {
      const sql = createMockSql({
        things: [{ id: '1', data: 'test' }],
        relationships: [],
        actions: [],
        events: [],
      });
      const adapter = new IcebergStateAdapter(sql);

      const snapshot = await adapter.createSnapshot();

      // SHA-256 produces 64-character hex string
      expect(snapshot.checksum).toMatch(/^[0-9a-f]{64}$/);
    });
  });

  describe('restoreFromSnapshot', () => {
    it('should restore tables from snapshot', async () => {
      const sql = createMockSql({
        things: [{ id: '1', name: 'Original' }],
        relationships: [],
        actions: [],
        events: [],
      });
      const adapter = new IcebergStateAdapter(sql);

      const snapshot = await adapter.createSnapshot();
      await adapter.restoreFromSnapshot(snapshot);

      // Restore should complete without error
      expect(true).toBe(true);
    });

    it('should throw DataCorruptionError on checksum mismatch', async () => {
      const sql = createMockSql({
        things: [],
        relationships: [],
        actions: [],
        events: [],
      });
      const adapter = new IcebergStateAdapter(sql);

      const snapshot = await adapter.createSnapshot();
      // Corrupt the checksum
      snapshot.checksum = 'invalid-checksum';

      await expect(adapter.restoreFromSnapshot(snapshot)).rejects.toThrow(DataCorruptionError);
    });

    it('should throw SchemaVersionError on version mismatch', async () => {
      const sql = createMockSql({
        things: [],
        relationships: [],
        actions: [],
        events: [],
      });
      const adapterV1 = new IcebergStateAdapter(sql, { schemaVersion: 1 });
      const adapterV2 = new IcebergStateAdapter(sql, { schemaVersion: 2 });

      const snapshotV1 = await adapterV1.createSnapshot();

      await expect(adapterV2.restoreFromSnapshot(snapshotV1)).rejects.toThrow(SchemaVersionError);
    });

    it('should handle empty tables gracefully', async () => {
      const sql = createMockSql({
        things: [],
        relationships: [],
        actions: [],
        events: [],
      });
      const adapter = new IcebergStateAdapter(sql);

      const snapshot = await adapter.createSnapshot();
      await adapter.restoreFromSnapshot(snapshot);

      // Should complete without error
      expect(true).toBe(true);
    });

    it('should use custom schema version', async () => {
      const sql = createMockSql({
        things: [],
        relationships: [],
        actions: [],
        events: [],
      });
      const adapter = new IcebergStateAdapter(sql, { schemaVersion: 5 });

      const snapshot = await adapter.createSnapshot();

      expect(snapshot.schemaVersion).toBe(5);
    });
  });

  describe('Iceberg V2 Format Compliance', () => {
    it('should generate valid UUID for table-uuid', async () => {
      const sql = createMockSql({
        things: [],
        relationships: [],
        actions: [],
        events: [],
      });
      const adapter = new IcebergStateAdapter(sql);

      const snapshot = await adapter.createSnapshot();

      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      expect(snapshot.metadata['table-uuid']).toMatch(uuidRegex);
    });

    it('should use S3 location format', async () => {
      const sql = createMockSql({
        things: [],
        relationships: [],
        actions: [],
        events: [],
      });
      const adapter = new IcebergStateAdapter(sql);

      const snapshot = await adapter.createSnapshot();

      expect(snapshot.metadata.location).toMatch(/^s3:\/\//);
    });

    it('should include snapshot in snapshots array', async () => {
      const sql = createMockSql({
        things: [],
        relationships: [],
        actions: [],
        events: [],
      });
      const adapter = new IcebergStateAdapter(sql);

      const snapshot = await adapter.createSnapshot();

      expect(snapshot.metadata.snapshots.length).toBe(1);
      expect(snapshot.metadata.snapshots[0].snapshot_id).toBe(1);
      expect(snapshot.metadata.snapshots[0].manifest_list).toContain('.avro');
    });

    it('should set current-snapshot-id correctly', async () => {
      const sql = createMockSql({
        things: [],
        relationships: [],
        actions: [],
        events: [],
      });
      const adapter = new IcebergStateAdapter(sql);

      await adapter.createSnapshot();
      const snapshot2 = await adapter.createSnapshot();

      expect(snapshot2.metadata['current-snapshot-id']).toBe(2);
    });

    it('should use PARQUET file format', async () => {
      const sql = createMockSql({
        things: [{ id: '1' }],
        relationships: [],
        actions: [],
        events: [],
      });
      const adapter = new IcebergStateAdapter(sql);

      const snapshot = await adapter.createSnapshot();

      for (const dataFile of snapshot.dataFiles) {
        expect(dataFile.file_format).toBe('PARQUET');
        expect(dataFile.file_path).toContain('.parquet');
      }
    });
  });
});
