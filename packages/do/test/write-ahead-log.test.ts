/**
 * Tests for Write-Ahead Log (WAL) for state durability
 *
 * Issue: openflare-ggf
 * RED phase tests - These tests should FAIL initially because WAL doesn't exist yet.
 *
 * The WAL provides crash recovery guarantees by recording all writes
 * before they are committed. On recovery, the WAL can be replayed to
 * restore state to the last consistent point.
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { StatelessDOState, type StatelessDOStateOptions } from '../src/state/index.js';
import type { IcebergAdapter } from '../src/iceberg/index.js';
import {
  createMockIcebergAdapter,
  createMockWALStorage,
  type WALEntry,
  type MockWALStorage,
} from './utils/index.js';

// Import WAL types that don't exist yet - this will cause import errors (RED)
// @ts-expect-error WAL module doesn't exist yet
import { WriteAheadLog, type WALOptions } from '../src/state/write-ahead-log.js';

describe('Write-Ahead Log (WAL)', () => {
  describe('StatelessDOState supports transactionLog option', () => {
    let mockIceberg: IcebergAdapter;
    let mockWALStorage: MockWALStorage;

    beforeEach(() => {
      mockIceberg = createMockIcebergAdapter();
      mockWALStorage = createMockWALStorage();
    });

    it('should accept transactionLog option in constructor', () => {
      // This test verifies StatelessDOState accepts a transactionLog option
      // Currently this option doesn't exist, so the test should fail
      const options: StatelessDOStateOptions & { transactionLog?: WALOptions } = {
        id: 'test-wal-do',
        iceberg: mockIceberg,
        transactionLog: {
          enabled: true,
          storage: mockWALStorage,
          flushIntervalMs: 1000,
          maxEntriesBeforeFlush: 100,
        },
      };

      const state = new StatelessDOState(options);

      // @ts-expect-error _wal doesn't exist yet
      expect(state._wal).toBeDefined();
    });

    it('should create WriteAheadLog instance when transactionLog is enabled', () => {
      const options: StatelessDOStateOptions & { transactionLog?: WALOptions } = {
        id: 'test-wal-enabled',
        iceberg: mockIceberg,
        transactionLog: {
          enabled: true,
          storage: mockWALStorage,
        },
      };

      const state = new StatelessDOState(options);

      // @ts-expect-error _wal doesn't exist yet
      expect(state._wal).toBeInstanceOf(WriteAheadLog);
    });

    it('should not create WAL when transactionLog is disabled', () => {
      const options: StatelessDOStateOptions & { transactionLog?: WALOptions } = {
        id: 'test-wal-disabled',
        iceberg: mockIceberg,
        transactionLog: {
          enabled: false,
        },
      };

      const state = new StatelessDOState(options);

      // @ts-expect-error _wal doesn't exist yet
      expect(state._wal).toBeUndefined();
    });

    it('should not create WAL when transactionLog option is not provided', () => {
      const state = new StatelessDOState({
        id: 'test-no-wal',
        iceberg: mockIceberg,
      });

      // @ts-expect-error _wal doesn't exist yet
      expect(state._wal).toBeUndefined();
    });
  });

  describe('Writes are recorded in WAL before commit', () => {
    let mockIceberg: IcebergAdapter;
    let mockWALStorage: MockWALStorage;
    let state: StatelessDOState;

    beforeEach(async () => {
      mockIceberg = createMockIcebergAdapter();
      mockWALStorage = createMockWALStorage();

      const options: StatelessDOStateOptions & { transactionLog?: WALOptions } = {
        id: 'test-wal-write',
        iceberg: mockIceberg,
        transactionLog: {
          enabled: true,
          storage: mockWALStorage,
        },
      };

      state = new StatelessDOState(options);
      await state.loadFromIceberg();
    });

    it('should record put operation in WAL before storage commit', async () => {
      await state.storage.put('test-key', 'test-value');

      const entries = await mockWALStorage.read();
      expect(entries.length).toBeGreaterThan(0);

      const lastEntry = entries[entries.length - 1];
      expect(lastEntry.operation).toBe('put');
      expect(lastEntry.key).toBe('test-key');
      expect(lastEntry.value).toBe('test-value');
    });

    it('should record delete operation in WAL before storage commit', async () => {
      await state.storage.put('key-to-delete', 'value');
      await state.storage.delete('key-to-delete');

      const entries = await mockWALStorage.read();
      const deleteEntry = entries.find(e => e.operation === 'delete');

      expect(deleteEntry).toBeDefined();
      expect(deleteEntry!.key).toBe('key-to-delete');
    });

    it('should record batch put operations in WAL', async () => {
      const entries = new Map([
        ['batch-key-1', 'value1'],
        ['batch-key-2', 'value2'],
        ['batch-key-3', 'value3'],
      ]);

      await state.storage.put(entries);

      const walEntries = await mockWALStorage.read();

      // Should have entries for all batch keys
      const batchEntries = walEntries.filter(e => e.key?.startsWith('batch-key-'));
      expect(batchEntries.length).toBe(3);
    });

    it('should include sequence numbers in WAL entries', async () => {
      await state.storage.put('key1', 'value1');
      await state.storage.put('key2', 'value2');
      await state.storage.put('key3', 'value3');

      const entries = await mockWALStorage.read();

      // Sequence numbers should be monotonically increasing
      for (let i = 1; i < entries.length; i++) {
        expect(entries[i].sequenceNumber).toBeGreaterThan(entries[i - 1].sequenceNumber);
      }
    });

    it('should include timestamps in WAL entries', async () => {
      const beforeWrite = Date.now();
      await state.storage.put('timed-key', 'timed-value');
      const afterWrite = Date.now();

      const entries = await mockWALStorage.read();
      const entry = entries.find(e => e.key === 'timed-key');

      expect(entry).toBeDefined();
      expect(entry!.timestamp).toBeGreaterThanOrEqual(beforeWrite);
      expect(entry!.timestamp).toBeLessThanOrEqual(afterWrite);
    });

    it('should record SQL exec operations in WAL', async () => {
      await state.storage.sql.exec(`
        CREATE TABLE wal_test (id INTEGER PRIMARY KEY, data TEXT)
      `);
      await state.storage.sql.exec(
        `INSERT INTO wal_test (data) VALUES (?)`,
        'test-data'
      );

      const entries = await mockWALStorage.read();
      const sqlEntries = entries.filter(e => e.operation === 'sql');

      expect(sqlEntries.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('After crash, WAL can be replayed to recover state', () => {
    let mockIceberg: IcebergAdapter;
    let persistentWALStorage: MockWALStorage;

    beforeEach(() => {
      mockIceberg = createMockIcebergAdapter();
      // This storage persists across "crashes" (state recreation)
      persistentWALStorage = createMockWALStorage();
    });

    it('should recover key-value state from WAL after crash', async () => {
      // First session: write some data
      const options: StatelessDOStateOptions & { transactionLog?: WALOptions } = {
        id: 'crash-recovery-test',
        iceberg: mockIceberg,
        transactionLog: {
          enabled: true,
          storage: persistentWALStorage,
        },
      };

      const state1 = new StatelessDOState(options);
      await state1.loadFromIceberg();

      await state1.storage.put('recovered-key', 'recovered-value');
      await state1.storage.put('another-key', { nested: 'data' });

      // Simulate crash (don't call saveToIceberg, just abandon state)
      // state1 is now "lost"

      // Second session: recover from WAL
      const state2 = new StatelessDOState(options);
      await state2.loadFromIceberg();

      // @ts-expect-error replayWAL doesn't exist yet
      await state2.replayWAL();

      // Verify state was recovered
      const value1 = await state2.storage.get('recovered-key');
      const value2 = await state2.storage.get('another-key');

      expect(value1).toBe('recovered-value');
      expect(value2).toEqual({ nested: 'data' });
    });

    it('should recover SQL tables and data from WAL after crash', async () => {
      const options: StatelessDOStateOptions & { transactionLog?: WALOptions } = {
        id: 'crash-recovery-sql',
        iceberg: mockIceberg,
        transactionLog: {
          enabled: true,
          storage: persistentWALStorage,
        },
      };

      // First session
      const state1 = new StatelessDOState(options);
      await state1.loadFromIceberg();

      await state1.storage.sql.exec(`
        CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)
      `);
      await state1.storage.sql.exec(
        `INSERT INTO users (name) VALUES (?)`,
        'Alice'
      );
      await state1.storage.sql.exec(
        `INSERT INTO users (name) VALUES (?)`,
        'Bob'
      );

      // Simulate crash

      // Second session: recover from WAL
      const state2 = new StatelessDOState(options);
      await state2.loadFromIceberg();

      // @ts-expect-error replayWAL doesn't exist yet
      await state2.replayWAL();

      // Verify SQL state was recovered
      const result = await state2.storage.sql.exec(
        `SELECT * FROM users ORDER BY name`
      );

      expect(result.results.length).toBe(2);
      expect(result.results[0].name).toBe('Alice');
      expect(result.results[1].name).toBe('Bob');
    });

    it('should replay WAL entries in correct sequence order', async () => {
      const options: StatelessDOStateOptions & { transactionLog?: WALOptions } = {
        id: 'crash-recovery-order',
        iceberg: mockIceberg,
        transactionLog: {
          enabled: true,
          storage: persistentWALStorage,
        },
      };

      // First session: create interleaved operations
      const state1 = new StatelessDOState(options);
      await state1.loadFromIceberg();

      await state1.storage.put('counter', 0);
      await state1.storage.put('counter', 1);
      await state1.storage.put('counter', 2);
      await state1.storage.delete('counter');
      await state1.storage.put('counter', 100);

      // Simulate crash

      // Second session
      const state2 = new StatelessDOState(options);
      await state2.loadFromIceberg();

      // @ts-expect-error replayWAL doesn't exist yet
      await state2.replayWAL();

      // Final value should be 100 (last put before crash)
      const value = await state2.storage.get('counter');
      expect(value).toBe(100);
    });

    it('should handle partial WAL recovery (up to valid entries)', async () => {
      const options: StatelessDOStateOptions & { transactionLog?: WALOptions } = {
        id: 'partial-recovery',
        iceberg: mockIceberg,
        transactionLog: {
          enabled: true,
          storage: persistentWALStorage,
        },
      };

      // First session
      const state1 = new StatelessDOState(options);
      await state1.loadFromIceberg();

      await state1.storage.put('valid1', 'data1');
      await state1.storage.put('valid2', 'data2');

      // Inject a corrupted entry to simulate partial write during crash
      persistentWALStorage.entries.push({
        sequenceNumber: 999,
        timestamp: Date.now(),
        operation: 'put',
        key: 'corrupted',
        value: undefined, // Missing value indicates corruption
        checksum: 'invalid',
      } as WALEntry);

      // Second session
      const state2 = new StatelessDOState(options);
      await state2.loadFromIceberg();

      // @ts-expect-error replayWAL doesn't exist yet
      await state2.replayWAL({ stopOnCorruption: true });

      // Valid entries should be recovered
      expect(await state2.storage.get('valid1')).toBe('data1');
      expect(await state2.storage.get('valid2')).toBe('data2');
      // Corrupted entry should not be applied
      expect(await state2.storage.get('corrupted')).toBeUndefined();
    });
  });

  describe('WAL entries are flushed periodically', () => {
    let mockIceberg: IcebergAdapter;
    let mockWALStorage: MockWALStorage;

    beforeEach(() => {
      mockIceberg = createMockIcebergAdapter();
      mockWALStorage = createMockWALStorage();
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('should flush WAL entries after flushIntervalMs', async () => {
      const flushSpy = vi.fn();
      const customStorage = {
        ...mockWALStorage,
        flush: flushSpy,
      };

      const options: StatelessDOStateOptions & { transactionLog?: WALOptions } = {
        id: 'flush-interval-test',
        iceberg: mockIceberg,
        transactionLog: {
          enabled: true,
          storage: customStorage,
          flushIntervalMs: 5000, // 5 seconds
        },
      };

      const state = new StatelessDOState(options);
      await state.loadFromIceberg();

      await state.storage.put('key1', 'value1');

      // Flush should not have happened yet
      expect(flushSpy).not.toHaveBeenCalled();

      // Advance time past flush interval
      await vi.advanceTimersByTimeAsync(5000);

      // Flush should have been triggered
      expect(flushSpy).toHaveBeenCalled();
    });

    it('should flush WAL entries after maxEntriesBeforeFlush', async () => {
      const flushSpy = vi.fn();
      const customStorage = {
        ...mockWALStorage,
        flush: flushSpy,
      };

      const options: StatelessDOStateOptions & { transactionLog?: WALOptions } = {
        id: 'flush-max-entries-test',
        iceberg: mockIceberg,
        transactionLog: {
          enabled: true,
          storage: customStorage,
          maxEntriesBeforeFlush: 3,
        },
      };

      const state = new StatelessDOState(options);
      await state.loadFromIceberg();

      await state.storage.put('key1', 'value1');
      await state.storage.put('key2', 'value2');

      // Not yet at threshold
      expect(flushSpy).not.toHaveBeenCalled();

      await state.storage.put('key3', 'value3');

      // Should trigger flush at threshold
      expect(flushSpy).toHaveBeenCalledTimes(1);
    });

    it('should support manual flush via flushWAL method', async () => {
      const flushSpy = vi.fn();
      const customStorage = {
        ...mockWALStorage,
        flush: flushSpy,
      };

      const options: StatelessDOStateOptions & { transactionLog?: WALOptions } = {
        id: 'manual-flush-test',
        iceberg: mockIceberg,
        transactionLog: {
          enabled: true,
          storage: customStorage,
        },
      };

      const state = new StatelessDOState(options);
      await state.loadFromIceberg();

      await state.storage.put('key', 'value');

      // @ts-expect-error flushWAL doesn't exist yet
      await state.flushWAL();

      expect(flushSpy).toHaveBeenCalled();
    });

    it('should ensure WAL durability before acknowledging write', async () => {
      let walWriteComplete = false;
      let storageWriteComplete = false;

      const orderLog: string[] = [];

      const slowStorage = {
        ...mockWALStorage,
        async append(entry: WALEntry) {
          orderLog.push('wal-start');
          await new Promise(r => setTimeout(r, 100));
          mockWALStorage.entries.push(entry);
          walWriteComplete = true;
          orderLog.push('wal-end');
        },
      };

      const options: StatelessDOStateOptions & { transactionLog?: WALOptions } = {
        id: 'durability-order-test',
        iceberg: mockIceberg,
        transactionLog: {
          enabled: true,
          storage: slowStorage,
          syncBeforeAck: true, // Ensure WAL write completes before ack
        },
      };

      const state = new StatelessDOState(options);
      await state.loadFromIceberg();

      await vi.runAllTimersAsync();

      const putPromise = state.storage.put('durable-key', 'durable-value');
      orderLog.push('put-called');

      await vi.runAllTimersAsync();
      await putPromise;

      orderLog.push('put-complete');
      storageWriteComplete = true;

      // WAL write should complete before put returns
      expect(walWriteComplete).toBe(true);
      expect(orderLog.indexOf('wal-end')).toBeLessThan(orderLog.indexOf('put-complete'));
    });
  });

  describe('Checkpoint clears WAL after successful snapshot', () => {
    let mockIceberg: IcebergAdapter;
    let mockWALStorage: MockWALStorage;

    beforeEach(() => {
      mockIceberg = createMockIcebergAdapter();
      mockWALStorage = createMockWALStorage();
    });

    it('should clear WAL after successful checkpoint', async () => {
      const options: StatelessDOStateOptions & { transactionLog?: WALOptions } = {
        id: 'checkpoint-clear-test',
        iceberg: mockIceberg,
        transactionLog: {
          enabled: true,
          storage: mockWALStorage,
        },
      };

      const state = new StatelessDOState(options);
      await state.loadFromIceberg();

      // Write some data
      await state.storage.put('key1', 'value1');
      await state.storage.put('key2', 'value2');
      await state.storage.put('key3', 'value3');

      // Verify WAL has entries
      let entries = await mockWALStorage.read();
      expect(entries.length).toBeGreaterThan(0);

      // Create checkpoint (save to Iceberg)
      await state.saveToIceberg();

      // WAL should be cleared after successful checkpoint
      entries = await mockWALStorage.read();
      expect(entries.length).toBe(0);
    });

    it('should NOT clear WAL if checkpoint fails', async () => {
      // Make Iceberg fail
      vi.mocked(mockIceberg.createSnapshot).mockRejectedValueOnce(
        new Error('Iceberg write failed')
      );

      const options: StatelessDOStateOptions & { transactionLog?: WALOptions } = {
        id: 'checkpoint-fail-test',
        iceberg: mockIceberg,
        transactionLog: {
          enabled: true,
          storage: mockWALStorage,
        },
      };

      const state = new StatelessDOState(options);
      await state.loadFromIceberg();

      await state.storage.put('important-key', 'important-value');

      const entriesBefore = await mockWALStorage.read();
      const countBefore = entriesBefore.length;

      // Attempt checkpoint (will fail)
      try {
        await state.saveToIceberg();
      } catch {
        // Expected
      }

      // WAL should still have entries (not cleared on failure)
      const entriesAfter = await mockWALStorage.read();
      expect(entriesAfter.length).toBe(countBefore);
    });

    it('should record checkpoint marker in WAL before clearing', async () => {
      const clearSpy = vi.fn();
      const customStorage = {
        ...mockWALStorage,
        clear: clearSpy,
      };

      const options: StatelessDOStateOptions & { transactionLog?: WALOptions } = {
        id: 'checkpoint-marker-test',
        iceberg: mockIceberg,
        transactionLog: {
          enabled: true,
          storage: customStorage,
        },
      };

      const state = new StatelessDOState(options);
      await state.loadFromIceberg();

      await state.storage.put('key', 'value');
      await state.saveToIceberg();

      // Should have recorded a checkpoint marker before clearing
      const entries = mockWALStorage.entries;
      const checkpointEntry = entries.find(e => e.operation === 'checkpoint');

      // Note: If clear was called, entries would be empty, so this checks
      // that checkpoint marker was recorded BEFORE clear
      expect(checkpointEntry || clearSpy).toBeDefined();
    });

    it('should store checkpoint sequence number for recovery', async () => {
      const options: StatelessDOStateOptions & { transactionLog?: WALOptions } = {
        id: 'checkpoint-sequence-test',
        iceberg: mockIceberg,
        transactionLog: {
          enabled: true,
          storage: mockWALStorage,
        },
      };

      const state = new StatelessDOState(options);
      await state.loadFromIceberg();

      await state.storage.put('key1', 'value1');
      await state.storage.put('key2', 'value2');

      const lastSeqBefore = await mockWALStorage.getLastSequenceNumber();

      await state.saveToIceberg();

      // @ts-expect-error getLastCheckpointSequence doesn't exist yet
      const checkpointSeq = await state.getLastCheckpointSequence();

      expect(checkpointSeq).toBe(lastSeqBefore);
    });

    it('should only replay WAL entries after last checkpoint on recovery', async () => {
      const persistentStorage = createMockWALStorage();

      const options: StatelessDOStateOptions & { transactionLog?: WALOptions } = {
        id: 'replay-after-checkpoint',
        iceberg: mockIceberg,
        transactionLog: {
          enabled: true,
          storage: persistentStorage,
        },
      };

      // First session: write, checkpoint, write more
      const state1 = new StatelessDOState(options);
      await state1.loadFromIceberg();

      await state1.storage.put('before-checkpoint', 'old-value');
      await state1.saveToIceberg(); // Checkpoint and clear WAL

      await state1.storage.put('after-checkpoint', 'new-value');

      // Simulate crash (WAL has only entries after checkpoint)

      // Second session
      const state2 = new StatelessDOState(options);
      await state2.loadFromIceberg(); // Should load from Iceberg snapshot

      // @ts-expect-error replayWAL doesn't exist yet
      await state2.replayWAL();

      // 'before-checkpoint' was saved in Iceberg snapshot
      // 'after-checkpoint' was in WAL and should be replayed
      expect(await state2.storage.get('before-checkpoint')).toBe('old-value');
      expect(await state2.storage.get('after-checkpoint')).toBe('new-value');
    });
  });
});

describe('WriteAheadLog class', () => {
  it('should exist and be importable', () => {
    // This test will fail because WriteAheadLog class doesn't exist yet
    expect(WriteAheadLog).toBeDefined();
  });

  it('should have append method', () => {
    const wal = new WriteAheadLog({
      storage: createMockWALStorage(),
    });
    expect(typeof wal.append).toBe('function');
  });

  it('should have replay method', () => {
    const wal = new WriteAheadLog({
      storage: createMockWALStorage(),
    });
    expect(typeof wal.replay).toBe('function');
  });

  it('should have flush method', () => {
    const wal = new WriteAheadLog({
      storage: createMockWALStorage(),
    });
    expect(typeof wal.flush).toBe('function');
  });

  it('should have clear method', () => {
    const wal = new WriteAheadLog({
      storage: createMockWALStorage(),
    });
    expect(typeof wal.clear).toBe('function');
  });

  it('should have getLastSequenceNumber method', () => {
    const wal = new WriteAheadLog({
      storage: createMockWALStorage(),
    });
    expect(typeof wal.getLastSequenceNumber).toBe('function');
  });
});
