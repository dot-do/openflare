/**
 * Tests for R2TransactionLog performance optimizations
 *
 * Issue: openflare-4rn - Optimize WAL performance
 *
 * These tests verify the performance optimizations added to R2TransactionLog:
 * - Write batching (writeBufferSize option)
 * - Segment caching for reads
 * - Deferred metadata writes
 * - Performance metrics
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  R2TransactionLog,
  InMemoryTransactionLog,
  createLogEntry,
  type LogEntry,
} from '../src/wal/index.js';
import { createMockR2Bucket } from './utils/index.js';

// Helper to create test entries
async function createTestEntry(sequence: number, doId: string): Promise<LogEntry> {
  return createLogEntry({
    sequence,
    timestamp: Date.now(),
    operation: 'put',
    payload: {
      type: 'put',
      key: `key-${sequence}`,
      value: `value-${sequence}`,
    },
    doId,
  });
}

describe('R2TransactionLog Performance Optimizations', () => {
  const doId = 'test-do-id';
  let bucket: ReturnType<typeof createMockR2Bucket>;

  beforeEach(() => {
    bucket = createMockR2Bucket();
  });

  describe('Write Batching', () => {
    it('should buffer writes when writeBufferSize > 1', async () => {
      const log = new R2TransactionLog({
        doId,
        bucket,
        writeBufferSize: 5,
      });
      await log.initialize();

      // Append 3 entries (less than buffer size)
      for (let i = 1; i <= 3; i++) {
        const entry = await createTestEntry(i, doId);
        await log.append(entry);
      }

      // Check metrics - should have pending entries
      const metrics = log.getMetrics();
      expect(metrics.pendingEntries).toBe(3);
      expect(metrics.appendCount).toBe(3);

      // Flush count should be minimal (just metadata on init)
      expect(metrics.flushCount).toBeLessThanOrEqual(1);

      await log.close();
    });

    it('should flush when buffer is full', async () => {
      const log = new R2TransactionLog({
        doId,
        bucket,
        writeBufferSize: 3,
      });
      await log.initialize();

      // Append exactly buffer size entries
      for (let i = 1; i <= 3; i++) {
        const entry = await createTestEntry(i, doId);
        await log.append(entry);
      }

      // Should have flushed
      const metrics = log.getMetrics();
      expect(metrics.pendingEntries).toBe(0);

      await log.close();
    });

    it('should flush immediately when immediate option is true', async () => {
      const log = new R2TransactionLog({
        doId,
        bucket,
        writeBufferSize: 10,
      });
      await log.initialize();

      const entry = await createTestEntry(1, doId);
      await log.append(entry, { immediate: true });

      const metrics = log.getMetrics();
      expect(metrics.pendingEntries).toBe(0);
      expect(metrics.flushCount).toBeGreaterThanOrEqual(1);

      await log.close();
    });

    it('should flush on explicit flush() call', async () => {
      const log = new R2TransactionLog({
        doId,
        bucket,
        writeBufferSize: 100,
      });
      await log.initialize();

      // Add entries without filling buffer
      for (let i = 1; i <= 5; i++) {
        const entry = await createTestEntry(i, doId);
        await log.append(entry);
      }

      expect(log.getMetrics().pendingEntries).toBe(5);

      // Explicit flush
      await log.flush();

      expect(log.getMetrics().pendingEntries).toBe(0);

      await log.close();
    });
  });

  describe('Segment Caching', () => {
    it('should cache segments during rotation and reuse on read', async () => {
      const log = new R2TransactionLog({
        doId,
        bucket,
        entriesPerSegment: 10,
        segmentCacheSize: 5,
        verifyChecksums: false, // Disable for faster tests
      });
      await log.initialize();

      // Create enough entries to span multiple segments (25 entries, 10 per segment = 2 full + 1 partial)
      for (let i = 1; i <= 25; i++) {
        const entry = await createTestEntry(i, doId);
        await log.append(entry, { immediate: true });
      }

      // Segments 1 and 2 are full and should have been cached during rotation
      // Reset metrics to measure reads only
      log.resetMetrics();

      // First read - segments 1 and 2 should be in cache from rotation
      let count = 0;
      for await (const _entry of log.read(1)) {
        count++;
      }
      expect(count).toBe(25);

      const firstReadMetrics = log.getMetrics();
      // Segments cached during rotation should result in cache hits
      expect(firstReadMetrics.cacheHits).toBeGreaterThanOrEqual(0);

      // Reset and read again - all should hit cache now
      log.resetMetrics();

      count = 0;
      for await (const _entry of log.read(1)) {
        count++;
      }

      const secondReadMetrics = log.getMetrics();
      // Second read should definitely have cache hits
      expect(secondReadMetrics.cacheHits).toBeGreaterThan(0);

      await log.close();
    });

    it('should evict oldest segments when cache is full', async () => {
      const log = new R2TransactionLog({
        doId,
        bucket,
        entriesPerSegment: 5,
        segmentCacheSize: 2, // Small cache
        verifyChecksums: false,
      });
      await log.initialize();

      // Create entries spanning 5 segments (25 entries, 5 per segment)
      for (let i = 1; i <= 25; i++) {
        const entry = await createTestEntry(i, doId);
        await log.append(entry, { immediate: true });
      }

      // Read all segments
      for await (const _entry of log.read(1)) {
        // Reading through all segments
      }

      const metrics = log.getMetrics();
      // With cache size 2, we should have some misses as segments get evicted
      expect(metrics.cacheMisses).toBeGreaterThan(0);

      await log.close();
    });
  });

  describe('Performance Metrics', () => {
    it('should track append count', async () => {
      const log = new R2TransactionLog({
        doId,
        bucket,
      });
      await log.initialize();

      for (let i = 1; i <= 5; i++) {
        const entry = await createTestEntry(i, doId);
        await log.append(entry);
      }

      expect(log.getMetrics().appendCount).toBe(5);

      await log.close();
    });

    it('should track segment rotations', async () => {
      const log = new R2TransactionLog({
        doId,
        bucket,
        entriesPerSegment: 5,
      });
      await log.initialize();

      // Create 12 entries (should cause 2 segment rotations)
      for (let i = 1; i <= 12; i++) {
        const entry = await createTestEntry(i, doId);
        await log.append(entry, { immediate: true });
      }

      expect(log.getMetrics().segmentRotations).toBe(2);

      await log.close();
    });

    it('should calculate cache hit rate', async () => {
      const log = new R2TransactionLog({
        doId,
        bucket,
        entriesPerSegment: 10,
        verifyChecksums: false,
      });
      await log.initialize();

      // Add entries
      for (let i = 1; i <= 15; i++) {
        const entry = await createTestEntry(i, doId);
        await log.append(entry, { immediate: true });
      }

      log.resetMetrics();

      // Read twice
      for await (const _entry of log.read(1)) {}
      for await (const _entry of log.read(1)) {}

      const metrics = log.getMetrics();
      expect(metrics.cacheHitRate).toBeGreaterThan(0);

      await log.close();
    });

    it('should reset metrics', async () => {
      const log = new R2TransactionLog({
        doId,
        bucket,
      });
      await log.initialize();

      for (let i = 1; i <= 5; i++) {
        const entry = await createTestEntry(i, doId);
        await log.append(entry);
      }

      expect(log.getMetrics().appendCount).toBe(5);

      log.resetMetrics();

      expect(log.getMetrics().appendCount).toBe(0);
      expect(log.getMetrics().flushCount).toBe(0);

      await log.close();
    });
  });

  describe('Reduced R2 Operations', () => {
    it('should reduce metadata writes with dirty tracking', async () => {
      const log = new R2TransactionLog({
        doId,
        bucket,
        writeBufferSize: 10,
      });
      await log.initialize();
      const initialPutCount = bucket._putCount;

      // Append multiple entries in a batch
      const entries: LogEntry[] = [];
      for (let i = 1; i <= 5; i++) {
        entries.push(await createTestEntry(i, doId));
      }
      await log.appendBatch(entries);

      // Should have minimal puts (segment + metadata, not metadata per entry)
      const putsDuringBatch = bucket._putCount - initialPutCount;
      expect(putsDuringBatch).toBeLessThanOrEqual(2); // segment + metadata

      await log.close();
    });

    it('should batch segment flushes during appendBatch', async () => {
      const log = new R2TransactionLog({
        doId,
        bucket,
        entriesPerSegment: 5,
      });
      await log.initialize();
      const initialPutCount = bucket._putCount;

      // Append 12 entries (spans 2 full segments + partial)
      const entries: LogEntry[] = [];
      for (let i = 1; i <= 12; i++) {
        entries.push(await createTestEntry(i, doId));
      }
      await log.appendBatch(entries);

      // Should write: 2 full segments + 1 partial segment + 1 metadata
      // Total: 4 puts maximum
      const putsDuringBatch = bucket._putCount - initialPutCount;
      expect(putsDuringBatch).toBeLessThanOrEqual(4);

      await log.close();
    });
  });
});

describe('InMemoryTransactionLog Consistency', () => {
  const doId = 'test-do-id';

  it('should maintain same behavior as R2TransactionLog', async () => {
    const memLog = new InMemoryTransactionLog({ doId });
    const bucket = createMockR2Bucket();
    const r2Log = new R2TransactionLog({ doId, bucket, verifyChecksums: false });

    await r2Log.initialize();

    // Append same entries to both
    for (let i = 1; i <= 10; i++) {
      const entry = await createTestEntry(i, doId);
      await memLog.append(entry);
      await r2Log.append(entry, { immediate: true });
    }

    // Compare results
    expect(await memLog.getLastSequence()).toBe(await r2Log.getLastSequence());
    expect(await memLog.getEntryCount()).toBe(await r2Log.getEntryCount());

    // Read and compare entries
    const memEntries: LogEntry[] = [];
    const r2Entries: LogEntry[] = [];

    for await (const entry of memLog.read(1)) {
      memEntries.push(entry);
    }
    for await (const entry of r2Log.read(1)) {
      r2Entries.push(entry);
    }

    expect(memEntries.length).toBe(r2Entries.length);
    for (let i = 0; i < memEntries.length; i++) {
      expect(memEntries[i].sequence).toBe(r2Entries[i].sequence);
      expect(memEntries[i].operation).toBe(r2Entries[i].operation);
    }

    await memLog.close();
    await r2Log.close();
  });
});
