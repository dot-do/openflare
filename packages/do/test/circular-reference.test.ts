/**
 * Tests for circular reference detection in serialize() function
 *
 * Issue: openflare-u31
 *
 * These tests verify that the serialize() function properly detects
 * and handles circular references in objects and arrays. Currently,
 * this detection does NOT exist, so these tests should FAIL (RED phase).
 *
 * The serialize() function is located in:
 * /Users/nathanclevenger/projects/openflare/packages/do/src/state/dosql-backend.ts
 */

import { describe, it, expect } from 'vitest';
import { DoSQLStorage } from '../src/state/dosql-backend.js';

/**
 * Helper to create a DoSQLStorage instance for testing serialization
 * through the put() method which calls serialize() internally.
 */
function createTestStorage(): DoSQLStorage {
  return new DoSQLStorage({ id: 'circular-ref-test' });
}

describe('Circular Reference Detection in serialize()', () => {
  describe('Self-referencing objects', () => {
    it('should detect and throw error for self-referencing object {a: self}', async () => {
      const storage = createTestStorage();

      // Create a self-referencing object
      const obj: Record<string, unknown> = { name: 'self-ref' };
      obj.self = obj; // Circular reference: obj.self -> obj

      // The serialize() function should detect this and throw a meaningful error
      // Currently, JSON.stringify will throw "Converting circular structure to JSON"
      // but we want a more descriptive error message
      await expect(storage.put('circular', obj)).rejects.toThrow(
        /circular reference detected/i
      );
    });

    it('should detect self-referencing object with nested path', async () => {
      const storage = createTestStorage();

      // Object references itself through a property
      const obj: Record<string, unknown> = {
        id: 1,
        data: {
          ref: null as unknown,
        },
      };
      (obj.data as Record<string, unknown>).ref = obj; // obj.data.ref -> obj

      await expect(storage.put('nested-self-ref', obj)).rejects.toThrow(
        /circular reference detected/i
      );
    });
  });

  describe('Two-level circular references', () => {
    it('should detect two-level circular reference {a: {b: parent}}', async () => {
      const storage = createTestStorage();

      // Two objects referencing each other
      const parent: Record<string, unknown> = { name: 'parent' };
      const child: Record<string, unknown> = { name: 'child' };

      parent.child = child;
      child.parent = parent; // Circular: parent -> child -> parent

      await expect(storage.put('two-level', parent)).rejects.toThrow(
        /circular reference detected/i
      );
    });

    it('should detect circular reference in sibling objects', async () => {
      const storage = createTestStorage();

      const objA: Record<string, unknown> = { name: 'A' };
      const objB: Record<string, unknown> = { name: 'B' };

      objA.sibling = objB;
      objB.sibling = objA; // A -> B -> A

      const container = { items: [objA, objB] };

      await expect(storage.put('siblings', container)).rejects.toThrow(
        /circular reference detected/i
      );
    });
  });

  describe('Circular arrays', () => {
    it('should detect array containing itself', async () => {
      const storage = createTestStorage();

      const arr: unknown[] = [1, 2, 3];
      arr.push(arr); // arr[3] -> arr

      await expect(storage.put('self-array', arr)).rejects.toThrow(
        /circular reference detected/i
      );
    });

    it('should detect nested array circular reference', async () => {
      const storage = createTestStorage();

      const outer: unknown[] = [1, 2];
      const inner: unknown[] = [3, 4];

      outer.push(inner);
      inner.push(outer); // outer -> inner -> outer

      await expect(storage.put('nested-array', outer)).rejects.toThrow(
        /circular reference detected/i
      );
    });

    it('should detect object-array circular reference', async () => {
      const storage = createTestStorage();

      const obj: Record<string, unknown> = { name: 'container' };
      const arr: unknown[] = ['item', obj];
      obj.items = arr; // obj -> arr -> obj

      await expect(storage.put('obj-array-circular', obj)).rejects.toThrow(
        /circular reference detected/i
      );
    });
  });

  describe('Meaningful error messages', () => {
    it('should provide error message that includes "circular reference"', async () => {
      const storage = createTestStorage();

      const obj: Record<string, unknown> = {};
      obj.self = obj;

      try {
        await storage.put('error-msg-test', obj);
        expect.fail('Expected an error to be thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
        const message = (error as Error).message.toLowerCase();
        expect(message).toContain('circular');
        expect(message).toContain('reference');
      }
    });

    it('should ideally indicate the path where circular reference was found', async () => {
      const storage = createTestStorage();

      const obj: Record<string, unknown> = {
        level1: {
          level2: {
            backRef: null as unknown,
          },
        },
      };
      ((obj.level1 as Record<string, unknown>).level2 as Record<string, unknown>).backRef = obj;

      try {
        await storage.put('path-error-test', obj);
        expect.fail('Expected an error to be thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
        const message = (error as Error).message.toLowerCase();
        // Should mention circular reference
        expect(message).toContain('circular');
      }
    });
  });

  describe('Deep but non-circular objects (should succeed)', () => {
    it('should successfully serialize a deep nested object without circular refs', async () => {
      const storage = createTestStorage();

      // Deep nesting but no circular references
      const deep = {
        level1: {
          level2: {
            level3: {
              level4: {
                level5: {
                  value: 'deeply nested',
                  number: 42,
                  bool: true,
                },
              },
            },
          },
        },
      };

      // Should not throw
      await expect(storage.put('deep-object', deep)).resolves.toBeUndefined();

      // Verify we can read it back
      const retrieved = await storage.get('deep-object');
      expect(retrieved).toEqual(deep);
    });

    it('should successfully serialize object with multiple references to same primitive', async () => {
      const storage = createTestStorage();

      const sharedString = 'shared value';
      const obj = {
        ref1: sharedString,
        ref2: sharedString,
        nested: {
          ref3: sharedString,
        },
      };

      // Primitives can be shared - no circular reference
      await expect(storage.put('shared-primitive', obj)).resolves.toBeUndefined();
    });

    it('should successfully serialize object with shared non-circular reference', async () => {
      const storage = createTestStorage();

      // Same object referenced multiple times but not circularly
      const sharedObj = { id: 'shared', data: [1, 2, 3] };
      const container = {
        first: sharedObj,
        second: sharedObj,
        third: { nested: sharedObj },
      };

      // This is a DAG (directed acyclic graph), not circular
      // JSON.stringify will duplicate the object, which is fine
      await expect(storage.put('shared-object', container)).resolves.toBeUndefined();
    });

    it('should successfully serialize complex nested arrays', async () => {
      const storage = createTestStorage();

      const complex = {
        matrix: [
          [1, 2, 3],
          [4, 5, 6],
          [7, 8, 9],
        ],
        nested: [[['deep']]],
        mixed: [
          { a: 1 },
          [{ b: 2 }, [{ c: 3 }]],
        ],
      };

      await expect(storage.put('complex-arrays', complex)).resolves.toBeUndefined();

      const retrieved = await storage.get('complex-arrays');
      expect(retrieved).toEqual(complex);
    });

    it('should handle Map and Set without false circular detection', async () => {
      const storage = createTestStorage();

      const mapSet = {
        myMap: new Map([['key1', 'value1'], ['key2', 'value2']]),
        mySet: new Set([1, 2, 3, 4, 5]),
      };

      await expect(storage.put('map-set', mapSet)).resolves.toBeUndefined();

      const retrieved = await storage.get<{ myMap: Map<string, string>; mySet: Set<number> }>('map-set');
      expect(retrieved?.myMap).toBeInstanceOf(Map);
      expect(retrieved?.mySet).toBeInstanceOf(Set);
    });

    it('should handle Date objects without false circular detection', async () => {
      const storage = createTestStorage();

      const withDates = {
        created: new Date('2024-01-01'),
        updated: new Date('2024-06-15'),
        nested: {
          anotherDate: new Date('2025-12-31'),
        },
      };

      // Should not throw - Date objects are not circular references
      await expect(storage.put('dates', withDates)).resolves.toBeUndefined();

      // Verify data was stored (deserialization of nested dates may vary)
      const retrieved = await storage.get<Record<string, unknown>>('dates');
      expect(retrieved).toBeDefined();
      expect(retrieved?.created).toBeDefined();
    });
  });
});
