/**
 * Performance benchmarks for Write-Ahead Log (WAL)
 *
 * These benchmarks measure the performance of the R2TransactionLog
 * and InMemoryTransactionLog implementations.
 *
 * Run with: npx vitest bench test/wal-performance.bench.ts
 */

import { describe, bench, beforeEach, afterEach } from 'vitest';
import {
  InMemoryTransactionLog,
  createLogEntry,
  type LogEntry,
} from '../src/wal/index.js';

// Helper to create test entries
async function createTestEntry(sequence: number, doId: string): Promise<LogEntry> {
  return createLogEntry({
    sequence,
    timestamp: Date.now(),
    operation: 'put',
    payload: {
      type: 'put',
      key: `key-${sequence}`,
      value: { data: `value-${sequence}`, nested: { level: 2 } },
    },
    doId,
  });
}

// Pre-generate entries for batch tests
async function generateEntries(count: number, startSeq: number, doId: string): Promise<LogEntry[]> {
  const entries: LogEntry[] = [];
  for (let i = 0; i < count; i++) {
    entries.push(await createTestEntry(startSeq + i, doId));
  }
  return entries;
}

describe('InMemoryTransactionLog Performance', () => {
  let log: InMemoryTransactionLog;
  const doId = 'bench-do-id';

  beforeEach(() => {
    log = new InMemoryTransactionLog({ doId });
  });

  afterEach(async () => {
    await log.close();
  });

  describe('Single Entry Append', () => {
    let sequence = 1;

    bench('append single entry', async () => {
      const entry = await createTestEntry(sequence++, doId);
      await log.append(entry);
    });
  });

  describe('Batch Append', () => {
    bench('appendBatch 10 entries', async () => {
      const startSeq = (await log.getLastSequence()) + 1;
      const entries = await generateEntries(10, startSeq, doId);
      await log.appendBatch(entries);
    });

    bench('appendBatch 100 entries', async () => {
      const startSeq = (await log.getLastSequence()) + 1;
      const entries = await generateEntries(100, startSeq, doId);
      await log.appendBatch(entries);
    });

    bench('appendBatch 1000 entries', async () => {
      const startSeq = (await log.getLastSequence()) + 1;
      const entries = await generateEntries(1000, startSeq, doId);
      await log.appendBatch(entries);
    });
  });

  describe('Read Operations', () => {
    beforeEach(async () => {
      // Pre-populate with entries
      const entries = await generateEntries(1000, 1, doId);
      await log.appendBatch(entries);
    });

    bench('read all entries (1000)', async () => {
      let count = 0;
      for await (const _entry of log.read(1)) {
        count++;
      }
    });

    bench('read last 100 entries', async () => {
      let count = 0;
      for await (const _entry of log.read(901)) {
        count++;
      }
    });

    bench('read middle 100 entries', async () => {
      let count = 0;
      for await (const entry of log.read(450)) {
        if (entry.sequence > 550) break;
        count++;
      }
    });
  });

  describe('Mixed Workload', () => {
    bench('append-read cycle', async () => {
      const seq = (await log.getLastSequence()) + 1;
      const entry = await createTestEntry(seq, doId);
      await log.append(entry);

      // Read back the entry
      for await (const _e of log.read(seq)) {
        break;
      }
    });
  });

  describe('Truncation', () => {
    beforeEach(async () => {
      const entries = await generateEntries(1000, 1, doId);
      await log.appendBatch(entries);
    });

    bench('truncate first 500 entries', async () => {
      await log.truncate(500);
    });
  });

  describe('Metadata Operations', () => {
    beforeEach(async () => {
      const entries = await generateEntries(1000, 1, doId);
      await log.appendBatch(entries);
    });

    bench('getLastSequence', async () => {
      await log.getLastSequence();
    });

    bench('getEntryCount', async () => {
      await log.getEntryCount();
    });

    bench('getApproximateSize', async () => {
      await log.getApproximateSize();
    });

    bench('needsCheckpoint', async () => {
      await log.needsCheckpoint();
    });
  });
});

describe('Entry Creation Performance', () => {
  const doId = 'bench-do-id';

  bench('createLogEntry (small payload)', async () => {
    await createLogEntry({
      sequence: 1,
      timestamp: Date.now(),
      operation: 'put',
      payload: { type: 'put', key: 'k', value: 'v' },
      doId,
    });
  });

  bench('createLogEntry (medium payload)', async () => {
    await createLogEntry({
      sequence: 1,
      timestamp: Date.now(),
      operation: 'put',
      payload: {
        type: 'put',
        key: 'medium-key',
        value: { data: 'x'.repeat(1000), nested: { a: 1, b: 2, c: 3 } },
      },
      doId,
    });
  });

  bench('createLogEntry (large payload)', async () => {
    await createLogEntry({
      sequence: 1,
      timestamp: Date.now(),
      operation: 'put',
      payload: {
        type: 'put',
        key: 'large-key',
        value: { data: 'x'.repeat(10000), array: Array.from({ length: 100 }, (_, i) => i) },
      },
      doId,
    });
  });
});

describe('Checksum Performance', () => {
  const doId = 'bench-do-id';

  bench('checksum calculation (small)', async () => {
    await createLogEntry({
      sequence: 1,
      timestamp: Date.now(),
      operation: 'put',
      payload: { type: 'put', key: 'k', value: 'v' },
      doId,
    });
  });

  bench('checksum calculation (1KB payload)', async () => {
    await createLogEntry({
      sequence: 1,
      timestamp: Date.now(),
      operation: 'put',
      payload: { type: 'put', key: 'k', value: 'x'.repeat(1024) },
      doId,
    });
  });

  bench('checksum calculation (10KB payload)', async () => {
    await createLogEntry({
      sequence: 1,
      timestamp: Date.now(),
      operation: 'put',
      payload: { type: 'put', key: 'k', value: 'x'.repeat(10240) },
      doId,
    });
  });
});
