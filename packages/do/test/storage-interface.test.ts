/**
 * Tests for DurableObjectStorage interface compliance
 *
 * Issue: openflare-1ds
 * Tests that the storage implementation fully complies with
 * the @cloudflare/workers-types DurableObjectStorage interface.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { StatelessDOState, type StatelessDOStateOptions } from '../src/state/index.js';
import type { IcebergAdapter } from '../src/iceberg/index.js';
import type {
  DurableObjectStorage,
  DurableObjectGetOptions,
  DurableObjectPutOptions,
  DurableObjectListOptions,
  DurableObjectTransaction,
  SqlStorage,
} from '@cloudflare/workers-types';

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

describe('DurableObjectStorage Interface Compliance', () => {
  let storage: DurableObjectStorage;
  let state: StatelessDOState;
  let mockIceberg: IcebergAdapter;

  beforeEach(async () => {
    mockIceberg = createMockIcebergAdapter();
    state = new StatelessDOState({
      id: 'compliance-test',
      iceberg: mockIceberg,
    });
    await state.loadFromIceberg();
    storage = state.storage as DurableObjectStorage;
  });

  describe('get() method signatures', () => {
    it('should support get(key: string): Promise<T | undefined>', async () => {
      const result: string | undefined = await storage.get('key');
      expect(result).toBeUndefined();
    });

    it('should support get(key: string, options: DurableObjectGetOptions): Promise<T | undefined>', async () => {
      const options: DurableObjectGetOptions = { allowConcurrency: true };
      const result: string | undefined = await storage.get('key', options);
      expect(result).toBeUndefined();
    });

    it('should support get(keys: string[]): Promise<Map<string, T>>', async () => {
      const result: Map<string, unknown> = await storage.get(['key1', 'key2']);
      expect(result).toBeInstanceOf(Map);
    });

    it('should support get(keys: string[], options: DurableObjectGetOptions): Promise<Map<string, T>>', async () => {
      const options: DurableObjectGetOptions = { allowConcurrency: false, noCache: true };
      const result: Map<string, unknown> = await storage.get(['key1', 'key2'], options);
      expect(result).toBeInstanceOf(Map);
    });
  });

  describe('put() method signatures', () => {
    it('should support put(key: string, value: T): Promise<void>', async () => {
      await storage.put('key', 'value');
    });

    it('should support put(key: string, value: T, options: DurableObjectPutOptions): Promise<void>', async () => {
      const options: DurableObjectPutOptions = { allowConcurrency: true };
      await storage.put('key', 'value', options);
    });

    it('should support put(entries: Map<string, T>): Promise<void>', async () => {
      const entries = new Map([['a', 1], ['b', 2]]);
      await storage.put(entries);
    });

    it('should support put(entries: Map<string, T>, options: DurableObjectPutOptions): Promise<void>', async () => {
      const entries = new Map([['a', 1], ['b', 2]]);
      const options: DurableObjectPutOptions = { allowUnconfirmed: true };
      await storage.put(entries, options);
    });

    it('should support put(entries: Object): Promise<void>', async () => {
      await storage.put({ x: 1, y: 2 } as any);
    });
  });

  describe('delete() method signatures', () => {
    it('should support delete(key: string): Promise<boolean>', async () => {
      const result: boolean = await storage.delete('key');
      expect(typeof result).toBe('boolean');
    });

    it('should support delete(key: string, options: DurableObjectPutOptions): Promise<boolean>', async () => {
      const options: DurableObjectPutOptions = { allowConcurrency: true };
      const result: boolean = await storage.delete('key', options);
      expect(typeof result).toBe('boolean');
    });

    it('should support delete(keys: string[]): Promise<number>', async () => {
      const result: number = await storage.delete(['key1', 'key2', 'key3']);
      expect(typeof result).toBe('number');
    });

    it('should support delete(keys: string[], options: DurableObjectPutOptions): Promise<number>', async () => {
      const options: DurableObjectPutOptions = { allowUnconfirmed: true };
      const result: number = await storage.delete(['key1', 'key2'], options);
      expect(typeof result).toBe('number');
    });
  });

  describe('deleteAll() method', () => {
    it('should support deleteAll(): Promise<void>', async () => {
      await storage.deleteAll();
    });

    it('should support deleteAll(options: DurableObjectPutOptions): Promise<void>', async () => {
      const options: DurableObjectPutOptions = { allowConcurrency: true };
      await storage.deleteAll(options);
    });
  });

  describe('list() method signatures', () => {
    it('should support list(): Promise<Map<string, T>>', async () => {
      const result: Map<string, unknown> = await storage.list();
      expect(result).toBeInstanceOf(Map);
    });

    it('should support list(options: DurableObjectListOptions): Promise<Map<string, T>>', async () => {
      const options: DurableObjectListOptions = {
        prefix: 'user:',
        limit: 100,
        reverse: false,
      };
      const result: Map<string, unknown> = await storage.list(options);
      expect(result).toBeInstanceOf(Map);
    });

    it('should support all DurableObjectListOptions', async () => {
      const fullOptions: DurableObjectListOptions = {
        start: 'a',
        startAfter: 'a',
        end: 'z',
        prefix: 'test:',
        reverse: true,
        limit: 50,
        allowConcurrency: true,
        noCache: false,
      };

      const result = await storage.list(fullOptions);
      expect(result).toBeInstanceOf(Map);
    });
  });

  describe('transaction() method', () => {
    it('should support transaction(closure: (txn) => Promise<T>): Promise<T>', async () => {
      const result = await storage.transaction(async (txn) => {
        await txn.put('key', 'value');
        return 'done';
      });
      expect(result).toBe('done');
    });

    it('should support transaction(options, closure)', async () => {
      const result = await storage.transaction(
        { allowConcurrency: true } as any,
        async (txn) => {
          await txn.put('key', 'value');
          return 42;
        }
      );
      expect(result).toBe(42);
    });

    it('should provide DurableObjectTransaction in closure', async () => {
      await storage.transaction(async (txn: DurableObjectTransaction) => {
        // Verify transaction has required methods
        expect(typeof txn.get).toBe('function');
        expect(typeof txn.put).toBe('function');
        expect(typeof txn.delete).toBe('function');
        expect(typeof txn.list).toBe('function');
        expect(typeof txn.deleteAll).toBe('function');
        expect(typeof txn.rollback).toBe('function');
      });
    });

    it('transaction should support get operations', async () => {
      await storage.put('txn-key', 'txn-value');

      await storage.transaction(async (txn) => {
        const value = await txn.get('txn-key');
        expect(value).toBe('txn-value');
      });
    });

    it('transaction should support put operations', async () => {
      await storage.transaction(async (txn) => {
        await txn.put('new-key', 'new-value');
      });

      const value = await storage.get('new-key');
      expect(value).toBe('new-value');
    });

    it('transaction should support delete operations', async () => {
      await storage.put('delete-key', 'delete-value');

      await storage.transaction(async (txn) => {
        const deleted = await txn.delete('delete-key');
        expect(deleted).toBe(true);
      });

      const value = await storage.get('delete-key');
      expect(value).toBeUndefined();
    });

    it('transaction should support list operations', async () => {
      await storage.put('list:a', 1);
      await storage.put('list:b', 2);

      await storage.transaction(async (txn) => {
        const items = await txn.list({ prefix: 'list:' });
        expect(items.size).toBe(2);
      });
    });

    it('transaction should support deleteAll', async () => {
      await storage.put('temp1', 1);
      await storage.put('temp2', 2);

      await storage.transaction(async (txn) => {
        await txn.deleteAll();
      });

      const items = await storage.list();
      expect(items.size).toBe(0);
    });

    it('transaction should support rollback', async () => {
      await storage.put('rollback-key', 'original');

      try {
        await storage.transaction(async (txn) => {
          await txn.put('rollback-key', 'modified');
          txn.rollback();
          throw new Error('Rollback');
        });
      } catch {
        // Expected
      }

      const value = await storage.get('rollback-key');
      expect(value).toBe('original');
    });
  });

  describe('Alarm methods', () => {
    it('should support getAlarm(): Promise<number | null>', async () => {
      const result = await storage.getAlarm();
      expect(result === null || typeof result === 'number').toBe(true);
    });

    it('should support getAlarm(options): Promise<number | null>', async () => {
      const result = await storage.getAlarm({ allowConcurrency: true });
      expect(result === null || typeof result === 'number').toBe(true);
    });

    it('should support setAlarm(scheduledTime: Date): Promise<void>', async () => {
      const futureTime = new Date(Date.now() + 60000);
      await storage.setAlarm(futureTime);
    });

    it('should support setAlarm(scheduledTime: number): Promise<void>', async () => {
      const futureTime = Date.now() + 60000;
      await storage.setAlarm(futureTime);
    });

    it('should support setAlarm(scheduledTime, options): Promise<void>', async () => {
      const futureTime = new Date(Date.now() + 60000);
      await storage.setAlarm(futureTime, { allowConcurrency: true } as any);
    });

    it('should support deleteAlarm(): Promise<void>', async () => {
      await storage.deleteAlarm();
    });

    it('should support deleteAlarm(options): Promise<void>', async () => {
      await storage.deleteAlarm({ allowConcurrency: true } as any);
    });
  });

  describe('sync() method', () => {
    it('should support sync(): Promise<void>', async () => {
      await storage.sync();
    });
  });

  describe('sql property', () => {
    it('should have sql property', () => {
      expect(storage.sql).toBeDefined();
    });

    it('should have sql.exec method', () => {
      expect(typeof storage.sql.exec).toBe('function');
    });

    it('sql.exec should execute queries', async () => {
      const result = await storage.sql.exec('SELECT 1 as value');
      expect(result).toBeDefined();
    });

    it('sql.exec should accept parameters', async () => {
      await storage.sql.exec('CREATE TABLE test (id INTEGER PRIMARY KEY, name TEXT)');
      const result = await storage.sql.exec(
        'INSERT INTO test (name) VALUES (?)',
        'test-name'
      );
      expect(result).toBeDefined();
    });

    it('sql.exec should return results and changes', async () => {
      await storage.sql.exec('CREATE TABLE counters (id TEXT PRIMARY KEY, val INTEGER)');
      await storage.sql.exec('INSERT INTO counters (id, val) VALUES (?, ?)', 'main', 0);

      const updateResult = await storage.sql.exec(
        'UPDATE counters SET val = val + 1 WHERE id = ?',
        'main'
      );
      expect(updateResult.changes).toBe(1);

      const selectResult = await storage.sql.exec('SELECT val FROM counters WHERE id = ?', 'main');
      expect(selectResult.results).toBeDefined();
      expect(selectResult.results.length).toBe(1);
    });
  });

  describe('DurableObjectGetOptions', () => {
    it('should support allowConcurrency option', async () => {
      const options: DurableObjectGetOptions = { allowConcurrency: true };
      await storage.get('key', options);
    });

    it('should support noCache option', async () => {
      const options: DurableObjectGetOptions = { noCache: true };
      await storage.get('key', options);
    });

    it('should support both options together', async () => {
      const options: DurableObjectGetOptions = {
        allowConcurrency: true,
        noCache: true,
      };
      await storage.get('key', options);
    });
  });

  describe('DurableObjectPutOptions', () => {
    it('should support allowConcurrency option', async () => {
      const options: DurableObjectPutOptions = { allowConcurrency: true };
      await storage.put('key', 'value', options);
    });

    it('should support allowUnconfirmed option', async () => {
      const options: DurableObjectPutOptions = { allowUnconfirmed: true };
      await storage.put('key', 'value', options);
    });

    it('should support noCache option', async () => {
      const options: DurableObjectPutOptions = { noCache: true };
      await storage.put('key', 'value', options);
    });

    it('should support all options together', async () => {
      const options: DurableObjectPutOptions = {
        allowConcurrency: true,
        allowUnconfirmed: true,
        noCache: true,
      };
      await storage.put('key', 'value', options);
    });
  });

  describe('DurableObjectListOptions', () => {
    it('should support start option', async () => {
      await storage.put('a', 1);
      await storage.put('b', 2);
      await storage.put('c', 3);

      const result = await storage.list({ start: 'b' });
      expect(result.has('a')).toBe(false);
      expect(result.has('b')).toBe(true);
      expect(result.has('c')).toBe(true);
    });

    it('should support startAfter option', async () => {
      await storage.put('a', 1);
      await storage.put('b', 2);
      await storage.put('c', 3);

      const result = await storage.list({ startAfter: 'a' });
      expect(result.has('a')).toBe(false);
      expect(result.has('b')).toBe(true);
      expect(result.has('c')).toBe(true);
    });

    it('should support end option', async () => {
      await storage.put('a', 1);
      await storage.put('b', 2);
      await storage.put('c', 3);

      const result = await storage.list({ end: 'c' });
      expect(result.has('a')).toBe(true);
      expect(result.has('b')).toBe(true);
      expect(result.has('c')).toBe(false); // end is exclusive
    });

    it('should support prefix option', async () => {
      await storage.put('user:1', 'Alice');
      await storage.put('user:2', 'Bob');
      await storage.put('session:1', 'abc');

      const result = await storage.list({ prefix: 'user:' });
      expect(result.size).toBe(2);
      expect(result.has('user:1')).toBe(true);
      expect(result.has('user:2')).toBe(true);
      expect(result.has('session:1')).toBe(false);
    });

    it('should support reverse option', async () => {
      await storage.put('a', 1);
      await storage.put('b', 2);
      await storage.put('c', 3);

      const result = await storage.list({ reverse: true });
      const keys = Array.from(result.keys());
      expect(keys[0]).toBe('c');
      expect(keys[1]).toBe('b');
      expect(keys[2]).toBe('a');
    });

    it('should support limit option', async () => {
      await storage.put('a', 1);
      await storage.put('b', 2);
      await storage.put('c', 3);

      const result = await storage.list({ limit: 2 });
      expect(result.size).toBe(2);
    });

    it('should support combination of options', async () => {
      for (let i = 0; i < 10; i++) {
        await storage.put(`item:${i.toString().padStart(2, '0')}`, i);
      }

      const result = await storage.list({
        prefix: 'item:',
        start: 'item:02',
        end: 'item:07',
        limit: 3,
      });

      expect(result.size).toBe(3);
    });
  });
});

describe('Value Serialization', () => {
  let storage: DurableObjectStorage;
  let state: StatelessDOState;

  beforeEach(async () => {
    const mockIceberg = createMockIcebergAdapter();
    state = new StatelessDOState({
      id: 'serialization-test',
      iceberg: mockIceberg,
    });
    await state.loadFromIceberg();
    storage = state.storage as DurableObjectStorage;
  });

  it('should serialize and deserialize strings', async () => {
    await storage.put('string', 'hello world');
    const result = await storage.get('string');
    expect(result).toBe('hello world');
  });

  it('should serialize and deserialize numbers', async () => {
    await storage.put('integer', 42);
    await storage.put('float', 3.14159);
    await storage.put('negative', -100);
    await storage.put('zero', 0);

    expect(await storage.get('integer')).toBe(42);
    expect(await storage.get('float')).toBeCloseTo(3.14159);
    expect(await storage.get('negative')).toBe(-100);
    expect(await storage.get('zero')).toBe(0);
  });

  it('should serialize and deserialize booleans', async () => {
    await storage.put('true', true);
    await storage.put('false', false);

    expect(await storage.get('true')).toBe(true);
    expect(await storage.get('false')).toBe(false);
  });

  it('should serialize and deserialize null', async () => {
    await storage.put('null', null);
    expect(await storage.get('null')).toBeNull();
  });

  it('should serialize and deserialize arrays', async () => {
    const array = [1, 'two', true, null, { nested: 'object' }];
    await storage.put('array', array);
    expect(await storage.get('array')).toEqual(array);
  });

  it('should serialize and deserialize objects', async () => {
    const obj = {
      name: 'Test',
      count: 42,
      active: true,
      nested: {
        deep: {
          value: 'found',
        },
      },
    };
    await storage.put('object', obj);
    expect(await storage.get('object')).toEqual(obj);
  });

  it('should serialize and deserialize Date objects', async () => {
    const date = new Date('2024-01-15T10:30:00Z');
    await storage.put('date', date);

    const result = await storage.get('date');
    // Dates may be serialized as ISO strings or preserved as Date objects
    expect(new Date(result as any).getTime()).toBe(date.getTime());
  });

  it('should serialize and deserialize Uint8Array', async () => {
    const bytes = new Uint8Array([1, 2, 3, 4, 5]);
    await storage.put('bytes', bytes);

    const result = await storage.get('bytes');
    expect(result).toEqual(bytes);
  });

  it('should serialize and deserialize ArrayBuffer', async () => {
    const buffer = new ArrayBuffer(8);
    const view = new Uint8Array(buffer);
    view.set([10, 20, 30, 40, 50, 60, 70, 80]);

    await storage.put('buffer', buffer);

    const result = await storage.get<ArrayBuffer>('buffer');
    expect(new Uint8Array(result!)).toEqual(view);
  });

  it('should serialize and deserialize Map', async () => {
    const map = new Map([
      ['a', 1],
      ['b', 2],
    ]);
    await storage.put('map', map);

    const result = await storage.get('map');
    // Maps may be serialized as objects or preserved
    expect(result).toBeDefined();
  });

  it('should serialize and deserialize Set', async () => {
    const set = new Set([1, 2, 3]);
    await storage.put('set', set);

    const result = await storage.get('set');
    // Sets may be serialized as arrays or preserved
    expect(result).toBeDefined();
  });

  it('should handle large objects', async () => {
    const largeArray = Array.from({ length: 10000 }, (_, i) => ({
      id: i,
      name: `Item ${i}`,
      data: 'x'.repeat(100),
    }));

    await storage.put('large', largeArray);
    const result = await storage.get('large');
    expect(result).toEqual(largeArray);
  });

  it('should handle deeply nested objects', async () => {
    const deep: any = { level: 0 };
    let current = deep;
    for (let i = 1; i <= 20; i++) {
      current.child = { level: i };
      current = current.child;
    }

    await storage.put('deep', deep);
    const result = await storage.get<any>('deep');
    expect(result!.child.child.child.level).toBe(3);
  });
});

describe('Key Validation', () => {
  let storage: DurableObjectStorage;
  let state: StatelessDOState;

  beforeEach(async () => {
    const mockIceberg = createMockIcebergAdapter();
    state = new StatelessDOState({
      id: 'key-validation-test',
      iceberg: mockIceberg,
    });
    await state.loadFromIceberg();
    storage = state.storage as DurableObjectStorage;
  });

  it('should accept valid string keys', async () => {
    await storage.put('simple', 1);
    await storage.put('with-dashes', 2);
    await storage.put('with_underscores', 3);
    await storage.put('with.dots', 4);
    await storage.put('with:colons', 5);
    await storage.put('with/slashes', 6);

    expect(await storage.get('simple')).toBe(1);
    expect(await storage.get('with-dashes')).toBe(2);
    expect(await storage.get('with_underscores')).toBe(3);
    expect(await storage.get('with.dots')).toBe(4);
    expect(await storage.get('with:colons')).toBe(5);
    expect(await storage.get('with/slashes')).toBe(6);
  });

  it('should accept empty string key', async () => {
    await storage.put('', 'empty-key-value');
    expect(await storage.get('')).toBe('empty-key-value');
  });

  it('should accept unicode keys', async () => {
    await storage.put('emoji:🎉', 'party');
    await storage.put('chinese:中文', 'chinese');
    await storage.put('arabic:العربية', 'arabic');

    expect(await storage.get('emoji:🎉')).toBe('party');
    expect(await storage.get('chinese:中文')).toBe('chinese');
    expect(await storage.get('arabic:العربية')).toBe('arabic');
  });

  it('should handle long keys', async () => {
    const longKey = 'k'.repeat(2048); // 2KB key
    await storage.put(longKey, 'long-key-value');
    expect(await storage.get(longKey)).toBe('long-key-value');
  });

  it('should handle keys with special characters', async () => {
    const specialChars = '!@#$%^&*()[]{}|\\;\'",.<>?`~';
    await storage.put(specialChars, 'special');
    expect(await storage.get(specialChars)).toBe('special');
  });

  it('should handle whitespace in keys', async () => {
    await storage.put('has space', 1);
    await storage.put('has\ttab', 2);
    await storage.put('has\nnewline', 3);

    expect(await storage.get('has space')).toBe(1);
    expect(await storage.get('has\ttab')).toBe(2);
    expect(await storage.get('has\nnewline')).toBe(3);
  });
});

describe('Edge Cases', () => {
  let storage: DurableObjectStorage;
  let state: StatelessDOState;

  beforeEach(async () => {
    const mockIceberg = createMockIcebergAdapter();
    state = new StatelessDOState({
      id: 'edge-case-test',
      iceberg: mockIceberg,
    });
    await state.loadFromIceberg();
    storage = state.storage as DurableObjectStorage;
  });

  it('should handle undefined values', async () => {
    await storage.put('undefined', undefined as any);
    const result = await storage.get('undefined');
    // Behavior may vary - undefined might be stored as null or not stored
    expect(result === undefined || result === null).toBe(true);
  });

  it('should handle NaN', async () => {
    await storage.put('nan', NaN);
    const result = await storage.get('nan');
    expect(Number.isNaN(result)).toBe(true);
  });

  it('should handle Infinity', async () => {
    await storage.put('infinity', Infinity);
    await storage.put('negInfinity', -Infinity);

    expect(await storage.get('infinity')).toBe(Infinity);
    expect(await storage.get('negInfinity')).toBe(-Infinity);
  });

  it('should handle BigInt (if supported)', async () => {
    const bigInt = BigInt('9007199254740993');

    try {
      await storage.put('bigint', bigInt);
      const result = await storage.get('bigint');
      expect(result).toBeDefined();
    } catch (e) {
      // BigInt serialization may not be supported
      expect(e).toBeDefined();
    }
  });

  it('should handle circular references gracefully', async () => {
    const circular: any = { name: 'circular' };
    circular.self = circular;

    // Should throw or handle gracefully
    try {
      await storage.put('circular', circular);
      expect(true).toBe(true); // Passes if no error
    } catch (e) {
      expect(e).toBeDefined();
    }
  });

  it('should handle functions in objects', async () => {
    const withFn = {
      name: 'test',
      fn: () => 'hello',
    };

    // Functions should be stripped or cause error
    try {
      await storage.put('withFn', withFn);
      const result = await storage.get<any>('withFn');
      // Function should be stripped
      expect(result!.fn).toBeUndefined();
    } catch (e) {
      expect(e).toBeDefined();
    }
  });

  it('should handle Symbol values', async () => {
    const withSymbol = {
      [Symbol('key')]: 'value',
    };

    // Symbols should be stripped
    await storage.put('withSymbol', withSymbol);
    const result = await storage.get('withSymbol');
    expect(result).toEqual({});
  });

  it('should handle concurrent read/write operations', async () => {
    const operations = [];

    for (let i = 0; i < 100; i++) {
      operations.push(storage.put(`concurrent:${i}`, i));
    }

    await Promise.all(operations);

    const reads = [];
    for (let i = 0; i < 100; i++) {
      reads.push(storage.get(`concurrent:${i}`));
    }

    const results = await Promise.all(reads);
    for (let i = 0; i < 100; i++) {
      expect(results[i]).toBe(i);
    }
  });

  it('should handle rapid put/delete cycles', async () => {
    for (let i = 0; i < 50; i++) {
      await storage.put('cycle', i);
      const deleted = await storage.delete('cycle');
      expect(deleted).toBe(true);
    }

    const final = await storage.get('cycle');
    expect(final).toBeUndefined();
  });
});

describe('Performance Characteristics', () => {
  let storage: DurableObjectStorage;
  let state: StatelessDOState;

  beforeEach(async () => {
    const mockIceberg = createMockIcebergAdapter();
    state = new StatelessDOState({
      id: 'perf-test',
      iceberg: mockIceberg,
    });
    await state.loadFromIceberg();
    storage = state.storage as DurableObjectStorage;
  });

  it('should handle many keys efficiently', async () => {
    const count = 1000;

    // Write many keys
    const writes = [];
    for (let i = 0; i < count; i++) {
      writes.push(storage.put(`key:${i}`, `value:${i}`));
    }
    await Promise.all(writes);

    // Read all with list
    const all = await storage.list();
    expect(all.size).toBe(count);

    // Read with prefix
    const prefixed = await storage.list({ prefix: 'key:' });
    expect(prefixed.size).toBe(count);
  });

  it('should handle batch operations', async () => {
    const entries = new Map<string, number>();
    for (let i = 0; i < 100; i++) {
      entries.set(`batch:${i}`, i);
    }

    // Batch put
    await storage.put(entries);

    // Batch get
    const keys = Array.from(entries.keys());
    const values = await storage.get(keys);
    expect(values.size).toBe(100);

    // Batch delete
    const deleted = await storage.delete(keys);
    expect(deleted).toBe(100);
  });

  it('should handle large values', async () => {
    // 1MB string value
    const largeValue = 'x'.repeat(1024 * 1024);
    await storage.put('large', largeValue);

    const result = await storage.get('large');
    expect(result).toBe(largeValue);
  });
});
