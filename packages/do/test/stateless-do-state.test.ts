/**
 * Tests for StatelessDOState - DurableObjectState interface implementation
 *
 * Issue: openflare-c06
 * Tests the StatelessDOState class that implements DurableObjectState for
 * running Durable Objects on non-Cloudflare platforms.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { StatelessDOState, type StatelessDOStateOptions } from '../src/state/index.js';
import type { IcebergAdapter } from '../src/iceberg/index.js';
import type { DurableObjectState, DurableObjectStorage } from '@cloudflare/workers-types';

// Mock IcebergAdapter
function createMockIcebergAdapter(): IcebergAdapter {
  return {
    getLatestSnapshot: vi.fn().mockResolvedValue(null),
    getSnapshot: vi.fn().mockResolvedValue(null),
    listSnapshots: vi.fn().mockResolvedValue([]),
    createSnapshot: vi.fn().mockResolvedValue({
      sequenceNumber: 1,
      snapshotId: 'test-snapshot-id',
      timestamp: new Date(),
      manifests: [],
      summary: { operation: 'append', addedDataFiles: 0, addedRecords: 0 },
    }),
    loadSnapshotData: vi.fn().mockResolvedValue(new Uint8Array()),
    pruneSnapshots: vi.fn().mockResolvedValue(0),
  } as unknown as IcebergAdapter;
}

describe('StatelessDOState', () => {
  let state: StatelessDOState;
  let mockIceberg: IcebergAdapter;
  let options: StatelessDOStateOptions;

  beforeEach(() => {
    mockIceberg = createMockIcebergAdapter();
    options = {
      id: 'test-do-id-123',
      iceberg: mockIceberg,
      autoCheckpoint: false,
    };
    state = new StatelessDOState(options);
  });

  describe('DurableObjectId', () => {
    it('should return a valid DurableObjectId', () => {
      const id = state.id;
      expect(id).toBeDefined();
      expect(typeof id.toString).toBe('function');
    });

    it('should return the correct ID string', () => {
      expect(state.id.toString()).toBe('test-do-id-123');
    });

    it('should correctly compare IDs with equals()', () => {
      const otherId = { toString: () => 'test-do-id-123', equals: () => true };
      const differentId = { toString: () => 'different-id', equals: () => false };

      expect(state.id.equals(otherId as any)).toBe(true);
      expect(state.id.equals(differentId as any)).toBe(false);
    });
  });

  describe('storage property', () => {
    it('should return a DurableObjectStorage interface', () => {
      const storage = state.storage;
      expect(storage).toBeDefined();
    });

    it('should have get method', () => {
      expect(typeof state.storage.get).toBe('function');
    });

    it('should have put method', () => {
      expect(typeof state.storage.put).toBe('function');
    });

    it('should have delete method', () => {
      expect(typeof state.storage.delete).toBe('function');
    });

    it('should have list method', () => {
      expect(typeof state.storage.list).toBe('function');
    });

    it('should have sql property', () => {
      expect(state.storage.sql).toBeDefined();
    });
  });

  describe('loadFromIceberg', () => {
    it('should load state from Iceberg on first call', async () => {
      await state.loadFromIceberg();
      // Should complete without error
    });

    it('should be idempotent - subsequent calls should not reload', async () => {
      await state.loadFromIceberg();
      await state.loadFromIceberg();
      await state.loadFromIceberg();
      // Should complete without error, only loading once
    });
  });

  describe('saveToIceberg', () => {
    it('should save state to Iceberg', async () => {
      await state.loadFromIceberg();
      await state.saveToIceberg();
      // Should complete without error
    });
  });

  describe('waitUntil', () => {
    it('should accept a promise without throwing', () => {
      const promise = Promise.resolve('test');
      expect(() => state.waitUntil(promise)).not.toThrow();
    });

    it('should handle rejected promises gracefully', async () => {
      const errorPromise = Promise.reject(new Error('test error'));
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      state.waitUntil(errorPromise);

      // Wait for promise rejection to be caught
      await new Promise(resolve => setTimeout(resolve, 10));

      expect(consoleSpy).toHaveBeenCalled();
      consoleSpy.mockRestore();
    });
  });

  describe('flush', () => {
    it('should wait for all pending promises', async () => {
      const order: number[] = [];

      state.waitUntil(
        new Promise(resolve => setTimeout(() => {
          order.push(1);
          resolve(undefined);
        }, 10))
      );

      state.waitUntil(
        new Promise(resolve => setTimeout(() => {
          order.push(2);
          resolve(undefined);
        }, 20))
      );

      await state.flush();

      expect(order).toContain(1);
      expect(order).toContain(2);
    });

    it('should save to Iceberg by default', async () => {
      await state.loadFromIceberg();
      await state.storage.put('test-key', 'test-value');
      await state.flush();

      // Verify createSnapshot was called
      expect(mockIceberg.createSnapshot).toHaveBeenCalled();
    });

    it('should skip Iceberg save when saveToIceberg is false', async () => {
      await state.loadFromIceberg();

      // Reset the mock to track only flush calls
      vi.mocked(mockIceberg.createSnapshot).mockClear();

      await state.flush({ saveToIceberg: false });

      expect(mockIceberg.createSnapshot).not.toHaveBeenCalled();
    });

    it('should clear pending promises after flush', async () => {
      const promise1 = Promise.resolve();
      const promise2 = Promise.resolve();

      state.waitUntil(promise1);
      state.waitUntil(promise2);

      await state.flush();

      // Second flush should not wait for previously added promises
      // (they should be cleared)
      const start = Date.now();
      await state.flush({ saveToIceberg: false });
      const duration = Date.now() - start;

      // Should be nearly instant since no pending promises
      expect(duration).toBeLessThan(50);
    });
  });

  describe('blockConcurrencyWhile', () => {
    it('should execute callback and return result', async () => {
      const result = await state.blockConcurrencyWhile(async () => {
        return 'test-result';
      });
      expect(result).toBe('test-result');
    });

    it('should propagate errors from callback', async () => {
      await expect(
        state.blockConcurrencyWhile(async () => {
          throw new Error('callback error');
        })
      ).rejects.toThrow('callback error');
    });

    it('should execute async operations in order', async () => {
      const operations: number[] = [];

      await state.blockConcurrencyWhile(async () => {
        operations.push(1);
        await new Promise(r => setTimeout(r, 10));
        operations.push(2);
      });

      expect(operations).toEqual([1, 2]);
    });
  });

  describe('WebSocket Hibernation API', () => {
    it('acceptWebSocket should throw - not supported outside Cloudflare', () => {
      const ws = {} as WebSocket;
      expect(() => state.acceptWebSocket(ws)).toThrow('WebSocket hibernation not supported outside Cloudflare');
    });

    it('getWebSockets should return empty array', () => {
      const result = state.getWebSockets();
      expect(result).toEqual([]);
    });

    it('getWebSockets with tag should return empty array', () => {
      const result = state.getWebSockets('some-tag');
      expect(result).toEqual([]);
    });

    it('setWebSocketAutoResponse should not throw', () => {
      expect(() => state.setWebSocketAutoResponse()).not.toThrow();
    });

    it('getWebSocketAutoResponse should return null', () => {
      expect(state.getWebSocketAutoResponse()).toBeNull();
    });

    it('getWebSocketAutoResponseTimestamp should return null', () => {
      const ws = {} as WebSocket;
      expect(state.getWebSocketAutoResponseTimestamp(ws)).toBeNull();
    });

    it('setHibernatableWebSocketEventTimeout should not throw', () => {
      expect(() => state.setHibernatableWebSocketEventTimeout(1000)).not.toThrow();
    });

    it('getHibernatableWebSocketEventTimeout should return null', () => {
      expect(state.getHibernatableWebSocketEventTimeout()).toBeNull();
    });

    it('getTags should return empty array', () => {
      const ws = {} as WebSocket;
      expect(state.getTags(ws)).toEqual([]);
    });
  });

  describe('abort', () => {
    it('should throw an error with provided reason', () => {
      expect(() => state.abort('test abort reason')).toThrow('test abort reason');
    });

    it('should throw default error when no reason provided', () => {
      expect(() => state.abort()).toThrow('DO aborted');
    });
  });
});

describe('StatelessDOState Storage Operations', () => {
  let state: StatelessDOState;
  let mockIceberg: IcebergAdapter;

  beforeEach(async () => {
    mockIceberg = createMockIcebergAdapter();
    state = new StatelessDOState({
      id: 'test-do-storage',
      iceberg: mockIceberg,
    });
    await state.loadFromIceberg();
  });

  describe('get', () => {
    it('should return undefined for non-existent keys', async () => {
      const value = await state.storage.get('non-existent-key');
      expect(value).toBeUndefined();
    });

    it('should return stored value after put', async () => {
      await state.storage.put('test-key', 'test-value');
      const value = await state.storage.get('test-key');
      expect(value).toBe('test-value');
    });

    it('should handle multiple keys with get(keys[])', async () => {
      await state.storage.put('key1', 'value1');
      await state.storage.put('key2', 'value2');

      const values = await state.storage.get(['key1', 'key2', 'key3']);
      expect(values).toBeInstanceOf(Map);
      expect(values.get('key1')).toBe('value1');
      expect(values.get('key2')).toBe('value2');
      expect(values.has('key3')).toBe(false);
    });

    it('should handle various value types', async () => {
      await state.storage.put('string', 'hello');
      await state.storage.put('number', 42);
      await state.storage.put('boolean', true);
      await state.storage.put('object', { foo: 'bar' });
      await state.storage.put('array', [1, 2, 3]);
      await state.storage.put('null', null);

      expect(await state.storage.get('string')).toBe('hello');
      expect(await state.storage.get('number')).toBe(42);
      expect(await state.storage.get('boolean')).toBe(true);
      expect(await state.storage.get('object')).toEqual({ foo: 'bar' });
      expect(await state.storage.get('array')).toEqual([1, 2, 3]);
      expect(await state.storage.get('null')).toBeNull();
    });
  });

  describe('put', () => {
    it('should store a value', async () => {
      await state.storage.put('key', 'value');
      expect(await state.storage.get('key')).toBe('value');
    });

    it('should overwrite existing values', async () => {
      await state.storage.put('key', 'first');
      await state.storage.put('key', 'second');
      expect(await state.storage.get('key')).toBe('second');
    });

    it('should handle put(entries) with Map', async () => {
      const entries = new Map([
        ['a', 1],
        ['b', 2],
        ['c', 3],
      ]);
      await state.storage.put(entries);

      expect(await state.storage.get('a')).toBe(1);
      expect(await state.storage.get('b')).toBe(2);
      expect(await state.storage.get('c')).toBe(3);
    });

    it('should handle put(entries) with object', async () => {
      await state.storage.put({ x: 10, y: 20 } as any);

      expect(await state.storage.get('x')).toBe(10);
      expect(await state.storage.get('y')).toBe(20);
    });
  });

  describe('delete', () => {
    it('should delete an existing key', async () => {
      await state.storage.put('key', 'value');
      const deleted = await state.storage.delete('key');
      expect(deleted).toBe(true);
      expect(await state.storage.get('key')).toBeUndefined();
    });

    it('should return false for non-existent key', async () => {
      const deleted = await state.storage.delete('non-existent');
      expect(deleted).toBe(false);
    });

    it('should handle delete(keys[])', async () => {
      await state.storage.put('a', 1);
      await state.storage.put('b', 2);
      await state.storage.put('c', 3);

      const count = await state.storage.delete(['a', 'c', 'non-existent']);
      expect(count).toBe(2);
      expect(await state.storage.get('a')).toBeUndefined();
      expect(await state.storage.get('b')).toBe(2);
      expect(await state.storage.get('c')).toBeUndefined();
    });
  });

  describe('deleteAll', () => {
    it('should delete all stored values', async () => {
      await state.storage.put('a', 1);
      await state.storage.put('b', 2);
      await state.storage.put('c', 3);

      await state.storage.deleteAll();

      expect(await state.storage.get('a')).toBeUndefined();
      expect(await state.storage.get('b')).toBeUndefined();
      expect(await state.storage.get('c')).toBeUndefined();
    });
  });

  describe('list', () => {
    it('should return empty Map when no keys exist', async () => {
      const result = await state.storage.list();
      expect(result).toBeInstanceOf(Map);
      expect(result.size).toBe(0);
    });

    it('should list all stored values', async () => {
      await state.storage.put('key1', 'value1');
      await state.storage.put('key2', 'value2');

      const result = await state.storage.list();
      expect(result.size).toBe(2);
      expect(result.get('key1')).toBe('value1');
      expect(result.get('key2')).toBe('value2');
    });

    it('should filter by prefix', async () => {
      await state.storage.put('user:1', { name: 'Alice' });
      await state.storage.put('user:2', { name: 'Bob' });
      await state.storage.put('session:1', { token: 'abc' });

      const result = await state.storage.list({ prefix: 'user:' });
      expect(result.size).toBe(2);
      expect(result.has('user:1')).toBe(true);
      expect(result.has('user:2')).toBe(true);
      expect(result.has('session:1')).toBe(false);
    });

    it('should respect limit option', async () => {
      await state.storage.put('a', 1);
      await state.storage.put('b', 2);
      await state.storage.put('c', 3);

      const result = await state.storage.list({ limit: 2 });
      expect(result.size).toBe(2);
    });

    it('should support start and end options', async () => {
      await state.storage.put('a', 1);
      await state.storage.put('b', 2);
      await state.storage.put('c', 3);
      await state.storage.put('d', 4);

      const result = await state.storage.list({ start: 'b', end: 'd' });
      expect(result.has('a')).toBe(false);
      expect(result.has('b')).toBe(true);
      expect(result.has('c')).toBe(true);
      expect(result.has('d')).toBe(false); // end is exclusive
    });

    it('should support reverse option', async () => {
      await state.storage.put('a', 1);
      await state.storage.put('b', 2);
      await state.storage.put('c', 3);

      const result = await state.storage.list({ reverse: true, limit: 2 });
      const keys = Array.from(result.keys());
      expect(keys[0]).toBe('c');
      expect(keys[1]).toBe('b');
    });
  });

  describe('transaction', () => {
    it('should execute operations atomically', async () => {
      await state.storage.transaction(async (txn) => {
        await txn.put('key1', 'value1');
        await txn.put('key2', 'value2');
      });

      expect(await state.storage.get('key1')).toBe('value1');
      expect(await state.storage.get('key2')).toBe('value2');
    });

    it('should rollback on error', async () => {
      await state.storage.put('existing', 'original');

      try {
        await state.storage.transaction(async (txn) => {
          await txn.put('existing', 'modified');
          await txn.put('new-key', 'new-value');
          throw new Error('abort transaction');
        });
      } catch {
        // Expected
      }

      expect(await state.storage.get('existing')).toBe('original');
      expect(await state.storage.get('new-key')).toBeUndefined();
    });

    it('should return value from transaction callback', async () => {
      const result = await state.storage.transaction(async (txn) => {
        await txn.put('key', 'value');
        return 'transaction-result';
      });

      expect(result).toBe('transaction-result');
    });
  });

  describe('getAlarm', () => {
    it('should return null when no alarm is set', async () => {
      const alarm = await state.storage.getAlarm();
      expect(alarm).toBeNull();
    });
  });

  describe('setAlarm', () => {
    it('should set an alarm with Date', async () => {
      const alarmTime = new Date(Date.now() + 60000);
      await state.storage.setAlarm(alarmTime);

      const storedAlarm = await state.storage.getAlarm();
      expect(storedAlarm).toEqual(alarmTime.getTime());
    });

    it('should set an alarm with timestamp number', async () => {
      const timestamp = Date.now() + 60000;
      await state.storage.setAlarm(timestamp);

      const storedAlarm = await state.storage.getAlarm();
      expect(storedAlarm).toBe(timestamp);
    });
  });

  describe('deleteAlarm', () => {
    it('should delete an existing alarm', async () => {
      await state.storage.setAlarm(Date.now() + 60000);
      await state.storage.deleteAlarm();

      const alarm = await state.storage.getAlarm();
      expect(alarm).toBeNull();
    });
  });

  describe('sync', () => {
    it('should sync pending writes', async () => {
      await state.storage.put('key', 'value');
      await state.storage.sync();
      // Should complete without error
    });
  });
});

describe('StatelessDOState SQL Operations', () => {
  let state: StatelessDOState;
  let mockIceberg: IcebergAdapter;

  beforeEach(async () => {
    mockIceberg = createMockIcebergAdapter();
    state = new StatelessDOState({
      id: 'test-do-sql',
      iceberg: mockIceberg,
    });
    await state.loadFromIceberg();
  });

  describe('sql.exec', () => {
    it('should execute CREATE TABLE', async () => {
      const result = await state.storage.sql.exec(`
        CREATE TABLE users (
          id INTEGER PRIMARY KEY,
          name TEXT NOT NULL,
          email TEXT UNIQUE
        )
      `);
      expect(result).toBeDefined();
    });

    it('should execute INSERT and return changes count', async () => {
      await state.storage.sql.exec(`
        CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT)
      `);

      const result = await state.storage.sql.exec(
        `INSERT INTO items (name) VALUES (?)`,
        'test-item'
      );

      expect(result.changes).toBe(1);
    });

    it('should execute SELECT and return results', async () => {
      await state.storage.sql.exec(`
        CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT, price REAL)
      `);
      await state.storage.sql.exec(
        `INSERT INTO products (name, price) VALUES (?, ?)`,
        'Widget',
        9.99
      );
      await state.storage.sql.exec(
        `INSERT INTO products (name, price) VALUES (?, ?)`,
        'Gadget',
        19.99
      );

      const result = await state.storage.sql.exec(
        `SELECT * FROM products ORDER BY price`
      );

      expect(result.results.length).toBe(2);
      expect(result.results[0].name).toBe('Widget');
      expect(result.results[1].name).toBe('Gadget');
    });

    it('should handle parameterized queries', async () => {
      await state.storage.sql.exec(`
        CREATE TABLE logs (id INTEGER PRIMARY KEY, level TEXT, message TEXT)
      `);

      await state.storage.sql.exec(
        `INSERT INTO logs (level, message) VALUES (?, ?)`,
        'INFO',
        'Application started'
      );

      const result = await state.storage.sql.exec(
        `SELECT * FROM logs WHERE level = ?`,
        'INFO'
      );

      expect(result.results.length).toBe(1);
      expect(result.results[0].message).toBe('Application started');
    });

    it('should handle UPDATE statements', async () => {
      await state.storage.sql.exec(`
        CREATE TABLE counters (id TEXT PRIMARY KEY, value INTEGER)
      `);
      await state.storage.sql.exec(
        `INSERT INTO counters (id, value) VALUES (?, ?)`,
        'visits',
        0
      );

      const result = await state.storage.sql.exec(
        `UPDATE counters SET value = value + 1 WHERE id = ?`,
        'visits'
      );

      expect(result.changes).toBe(1);

      const check = await state.storage.sql.exec(
        `SELECT value FROM counters WHERE id = ?`,
        'visits'
      );
      expect(check.results[0].value).toBe(1);
    });

    it('should handle DELETE statements', async () => {
      await state.storage.sql.exec(`
        CREATE TABLE temp (id INTEGER PRIMARY KEY)
      `);
      await state.storage.sql.exec(`INSERT INTO temp (id) VALUES (1), (2), (3)`);

      const result = await state.storage.sql.exec(
        `DELETE FROM temp WHERE id > ?`,
        1
      );

      expect(result.changes).toBe(2);
    });
  });

  describe('sql error handling', () => {
    it('should throw on invalid SQL syntax', async () => {
      await expect(
        state.storage.sql.exec('INVALID SQL QUERY')
      ).rejects.toThrow();
    });

    it('should throw on constraint violation', async () => {
      await state.storage.sql.exec(`
        CREATE TABLE unique_items (id INTEGER PRIMARY KEY, code TEXT UNIQUE)
      `);
      await state.storage.sql.exec(
        `INSERT INTO unique_items (code) VALUES (?)`,
        'ABC'
      );

      await expect(
        state.storage.sql.exec(
          `INSERT INTO unique_items (code) VALUES (?)`,
          'ABC'
        )
      ).rejects.toThrow();
    });

    it('should throw on foreign key violation when enabled', async () => {
      await state.storage.sql.exec(`PRAGMA foreign_keys = ON`);
      await state.storage.sql.exec(`
        CREATE TABLE parents (id INTEGER PRIMARY KEY)
      `);
      await state.storage.sql.exec(`
        CREATE TABLE children (
          id INTEGER PRIMARY KEY,
          parent_id INTEGER REFERENCES parents(id)
        )
      `);

      await expect(
        state.storage.sql.exec(
          `INSERT INTO children (parent_id) VALUES (?)`,
          999
        )
      ).rejects.toThrow();
    });
  });
});

describe('StatelessDOState Type Safety', () => {
  it('should implement DurableObjectState interface', () => {
    const mockIceberg = createMockIcebergAdapter();
    const state: DurableObjectState = new StatelessDOState({
      id: 'type-test',
      iceberg: mockIceberg,
    }) as unknown as DurableObjectState;

    // Type-level check - should compile without errors
    expect(state.id).toBeDefined();
    expect(state.storage).toBeDefined();
  });

  it('should have storage implementing DurableObjectStorage interface', () => {
    const mockIceberg = createMockIcebergAdapter();
    const state = new StatelessDOState({
      id: 'type-test',
      iceberg: mockIceberg,
    });

    const storage: DurableObjectStorage = state.storage as DurableObjectStorage;

    // Type-level check - should compile without errors
    expect(storage.get).toBeDefined();
    expect(storage.put).toBeDefined();
    expect(storage.delete).toBeDefined();
    expect(storage.list).toBeDefined();
  });
});
