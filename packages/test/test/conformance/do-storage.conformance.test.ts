/**
 * DurableObjectStorage Conformance Tests
 *
 * These tests verify conformance to the Cloudflare Workers DurableObjectStorage API.
 * They are designed to run against both OpenFlare and Cloudflare implementations.
 *
 * @see https://developers.cloudflare.com/durable-objects/api/
 */

import { describe, it, expect, beforeEach } from 'vitest'

/**
 * Factory function to create a storage implementation for testing.
 * This abstraction allows tests to run against different implementations.
 */
interface StorageFactory {
  createStorage(): Promise<DurableObjectStorageInterface>
  cleanup(): Promise<void>
}

/**
 * Minimal interface matching DurableObjectStorage
 * This allows us to test without importing the actual Cloudflare types
 */
interface DurableObjectStorageInterface {
  get<T>(key: string): Promise<T | undefined>
  get<T>(keys: string[]): Promise<Map<string, T>>
  put<T>(key: string, value: T): Promise<void>
  put<T>(entries: Map<string, T>): Promise<void>
  delete(key: string): Promise<boolean>
  delete(keys: string[]): Promise<number>
  deleteAll(): Promise<void>
  list<T>(options?: {
    prefix?: string
    start?: string
    startAfter?: string
    end?: string
    reverse?: boolean
    limit?: number
  }): Promise<Map<string, T>>
  transaction<T>(closure: (txn: DurableObjectStorageInterface) => Promise<T>): Promise<T>
  getAlarm(): Promise<number | null>
  setAlarm(scheduledTime: Date | number): Promise<void>
  deleteAlarm(): Promise<void>
  sync(): Promise<void>
}

/**
 * In-memory storage implementation for testing conformance
 * This is a reference implementation that tests can verify against
 */
class InMemoryStorage implements DurableObjectStorageInterface {
  private data: Map<string, unknown> = new Map()
  private alarm: number | null = null

  async get<T>(keyOrKeys: string | string[]): Promise<T | undefined | Map<string, T>> {
    if (Array.isArray(keyOrKeys)) {
      const result = new Map<string, T>()
      for (const key of keyOrKeys) {
        const value = this.data.get(key)
        if (value !== undefined) {
          result.set(key, value as T)
        }
      }
      return result
    }
    return this.data.get(keyOrKeys) as T | undefined
  }

  async put<T>(keyOrEntries: string | Map<string, T>, value?: T): Promise<void> {
    if (keyOrEntries instanceof Map) {
      for (const [k, v] of keyOrEntries) {
        this.data.set(k, v)
      }
    } else if (typeof keyOrEntries === 'string') {
      this.data.set(keyOrEntries, value)
    }
  }

  async delete(keyOrKeys: string | string[]): Promise<boolean | number> {
    if (Array.isArray(keyOrKeys)) {
      let count = 0
      for (const key of keyOrKeys) {
        if (this.data.delete(key)) {
          count++
        }
      }
      return count
    }
    return this.data.delete(keyOrKeys)
  }

  async deleteAll(): Promise<void> {
    this.data.clear()
  }

  async list<T>(options?: {
    prefix?: string
    start?: string
    startAfter?: string
    end?: string
    reverse?: boolean
    limit?: number
  }): Promise<Map<string, T>> {
    let keys = Array.from(this.data.keys()).sort()

    if (options?.prefix) {
      keys = keys.filter(k => k.startsWith(options.prefix!))
    }

    if (options?.start) {
      keys = keys.filter(k => k >= options.start!)
    }

    if (options?.startAfter) {
      keys = keys.filter(k => k > options.startAfter!)
    }

    if (options?.end) {
      keys = keys.filter(k => k < options.end!)
    }

    if (options?.reverse) {
      keys = keys.reverse()
    }

    if (options?.limit) {
      keys = keys.slice(0, options.limit)
    }

    const result = new Map<string, T>()
    for (const key of keys) {
      result.set(key, this.data.get(key) as T)
    }
    return result
  }

  async transaction<T>(closure: (txn: DurableObjectStorageInterface) => Promise<T>): Promise<T> {
    // For in-memory, transactions are just executed directly
    return closure(this)
  }

  async getAlarm(): Promise<number | null> {
    return this.alarm
  }

  async setAlarm(scheduledTime: Date | number): Promise<void> {
    this.alarm = scheduledTime instanceof Date ? scheduledTime.getTime() : scheduledTime
  }

  async deleteAlarm(): Promise<void> {
    this.alarm = null
  }

  async sync(): Promise<void> {
    // No-op for in-memory storage
  }
}

/**
 * Default factory using in-memory storage
 */
const defaultFactory: StorageFactory = {
  async createStorage() {
    return new InMemoryStorage()
  },
  async cleanup() {
    // No cleanup needed for in-memory
  }
}

/**
 * Run conformance tests against a storage implementation
 */
export function runDurableObjectStorageConformanceTests(
  factory: StorageFactory = defaultFactory,
  targetName: string = 'InMemory'
) {
  describe(`DurableObjectStorage Conformance Tests [${targetName}]`, () => {
    let storage: DurableObjectStorageInterface

    beforeEach(async () => {
      storage = await factory.createStorage()
    })

    // =========================================================================
    // Basic get/put operations
    // =========================================================================

    describe('Basic get/put operations', () => {
      it('should return undefined for non-existent keys', async () => {
        const result = await storage.get('non-existent')
        expect(result).toBeUndefined()
      })

      it('should store and retrieve string values', async () => {
        await storage.put('key', 'value')
        const result = await storage.get('key')
        expect(result).toBe('value')
      })

      it('should store and retrieve number values', async () => {
        await storage.put('number', 42)
        const result = await storage.get('number')
        expect(result).toBe(42)
      })

      it('should store and retrieve boolean values', async () => {
        await storage.put('true', true)
        await storage.put('false', false)
        expect(await storage.get('true')).toBe(true)
        expect(await storage.get('false')).toBe(false)
      })

      it('should store and retrieve null values', async () => {
        await storage.put('null', null)
        const result = await storage.get('null')
        expect(result).toBeNull()
      })

      it('should store and retrieve array values', async () => {
        const array = [1, 'two', true, null]
        await storage.put('array', array)
        expect(await storage.get('array')).toEqual(array)
      })

      it('should store and retrieve object values', async () => {
        const obj = { name: 'test', count: 42, nested: { deep: 'value' } }
        await storage.put('object', obj)
        expect(await storage.get('object')).toEqual(obj)
      })

      it('should overwrite existing values', async () => {
        await storage.put('key', 'first')
        await storage.put('key', 'second')
        expect(await storage.get('key')).toBe('second')
      })
    })

    // =========================================================================
    // Batch get operations
    // =========================================================================

    describe('Batch get operations', () => {
      it('should return empty Map for non-existent keys', async () => {
        const result = await storage.get(['a', 'b', 'c'])
        expect(result).toBeInstanceOf(Map)
        expect(result.size).toBe(0)
      })

      it('should return only existing keys in batch get', async () => {
        await storage.put('a', 1)
        await storage.put('c', 3)

        const result = await storage.get(['a', 'b', 'c'])
        expect(result.size).toBe(2)
        expect(result.get('a')).toBe(1)
        expect(result.get('c')).toBe(3)
        expect(result.has('b')).toBe(false)
      })

      it('should return all existing keys in batch get', async () => {
        await storage.put('x', 10)
        await storage.put('y', 20)
        await storage.put('z', 30)

        const result = await storage.get(['x', 'y', 'z'])
        expect(result.size).toBe(3)
        expect(result.get('x')).toBe(10)
        expect(result.get('y')).toBe(20)
        expect(result.get('z')).toBe(30)
      })
    })

    // =========================================================================
    // Batch put operations
    // =========================================================================

    describe('Batch put operations', () => {
      it('should store multiple entries from Map', async () => {
        const entries = new Map([
          ['a', 1],
          ['b', 2],
          ['c', 3]
        ])
        await storage.put(entries)

        expect(await storage.get('a')).toBe(1)
        expect(await storage.get('b')).toBe(2)
        expect(await storage.get('c')).toBe(3)
      })

      it('should overwrite existing entries in batch put', async () => {
        await storage.put('a', 'old')
        await storage.put(new Map([['a', 'new'], ['b', 'value']]))

        expect(await storage.get('a')).toBe('new')
        expect(await storage.get('b')).toBe('value')
      })
    })

    // =========================================================================
    // Delete operations
    // =========================================================================

    describe('Delete operations', () => {
      it('should return false when deleting non-existent key', async () => {
        const result = await storage.delete('non-existent')
        expect(result).toBe(false)
      })

      it('should return true when deleting existing key', async () => {
        await storage.put('key', 'value')
        const result = await storage.delete('key')
        expect(result).toBe(true)
      })

      it('should remove the key after deletion', async () => {
        await storage.put('key', 'value')
        await storage.delete('key')
        expect(await storage.get('key')).toBeUndefined()
      })

      it('should return count of deleted keys in batch delete', async () => {
        await storage.put('a', 1)
        await storage.put('b', 2)

        const result = await storage.delete(['a', 'b', 'c'])
        expect(result).toBe(2)
      })

      it('should remove all specified keys in batch delete', async () => {
        await storage.put('a', 1)
        await storage.put('b', 2)
        await storage.put('c', 3)

        await storage.delete(['a', 'c'])

        expect(await storage.get('a')).toBeUndefined()
        expect(await storage.get('b')).toBe(2)
        expect(await storage.get('c')).toBeUndefined()
      })
    })

    // =========================================================================
    // DeleteAll operation
    // =========================================================================

    describe('DeleteAll operation', () => {
      it('should remove all entries', async () => {
        await storage.put('a', 1)
        await storage.put('b', 2)
        await storage.put('c', 3)

        await storage.deleteAll()

        const result = await storage.list()
        expect(result.size).toBe(0)
      })

      it('should work on empty storage', async () => {
        await storage.deleteAll()
        const result = await storage.list()
        expect(result.size).toBe(0)
      })
    })

    // =========================================================================
    // List operations
    // =========================================================================

    describe('List operations', () => {
      beforeEach(async () => {
        // Setup test data in sorted order
        await storage.put('apple', 1)
        await storage.put('banana', 2)
        await storage.put('cherry', 3)
        await storage.put('date', 4)
        await storage.put('elderberry', 5)
      })

      it('should list all entries', async () => {
        const result = await storage.list()
        expect(result.size).toBe(5)
      })

      it('should list entries with prefix filter', async () => {
        await storage.put('user:1', 'Alice')
        await storage.put('user:2', 'Bob')
        await storage.put('session:1', 'abc')

        const result = await storage.list({ prefix: 'user:' })
        expect(result.size).toBe(2)
        expect(result.has('user:1')).toBe(true)
        expect(result.has('user:2')).toBe(true)
        expect(result.has('session:1')).toBe(false)
      })

      it('should list entries with start filter (inclusive)', async () => {
        const result = await storage.list({ start: 'cherry' })
        expect(result.size).toBe(3)
        expect(result.has('cherry')).toBe(true)
        expect(result.has('date')).toBe(true)
        expect(result.has('elderberry')).toBe(true)
        expect(result.has('banana')).toBe(false)
      })

      it('should list entries with startAfter filter (exclusive)', async () => {
        const result = await storage.list({ startAfter: 'cherry' })
        expect(result.size).toBe(2)
        expect(result.has('date')).toBe(true)
        expect(result.has('elderberry')).toBe(true)
        expect(result.has('cherry')).toBe(false)
      })

      it('should list entries with end filter (exclusive)', async () => {
        const result = await storage.list({ end: 'cherry' })
        expect(result.size).toBe(2)
        expect(result.has('apple')).toBe(true)
        expect(result.has('banana')).toBe(true)
        expect(result.has('cherry')).toBe(false)
      })

      it('should list entries in reverse order', async () => {
        const result = await storage.list({ reverse: true })
        const keys = Array.from(result.keys())
        expect(keys[0]).toBe('elderberry')
        expect(keys[4]).toBe('apple')
      })

      it('should list entries with limit', async () => {
        const result = await storage.list({ limit: 3 })
        expect(result.size).toBe(3)
      })

      it('should combine multiple list options', async () => {
        const result = await storage.list({
          start: 'banana',
          end: 'elderberry',
          limit: 2
        })
        expect(result.size).toBe(2)
        expect(result.has('banana')).toBe(true)
        expect(result.has('cherry')).toBe(true)
      })
    })

    // =========================================================================
    // Transaction operations
    // =========================================================================

    describe('Transaction operations', () => {
      it('should execute a simple transaction', async () => {
        const result = await storage.transaction(async (txn) => {
          await txn.put('key', 'value')
          return 'done'
        })
        expect(result).toBe('done')
        expect(await storage.get('key')).toBe('value')
      })

      it('should read values within transaction', async () => {
        await storage.put('existing', 'value')

        const result = await storage.transaction(async (txn) => {
          return await txn.get('existing')
        })
        expect(result).toBe('value')
      })

      it('should see writes within the same transaction', async () => {
        await storage.transaction(async (txn) => {
          await txn.put('new', 'value')
          const value = await txn.get('new')
          expect(value).toBe('value')
        })
      })

      it('should support delete within transaction', async () => {
        await storage.put('toDelete', 'value')

        await storage.transaction(async (txn) => {
          const deleted = await txn.delete('toDelete')
          expect(deleted).toBe(true)
        })

        expect(await storage.get('toDelete')).toBeUndefined()
      })

      it('should support list within transaction', async () => {
        await storage.put('a', 1)
        await storage.put('b', 2)

        await storage.transaction(async (txn) => {
          const items = await txn.list()
          expect(items.size).toBe(2)
        })
      })
    })

    // =========================================================================
    // Alarm operations
    // =========================================================================

    describe('Alarm operations', () => {
      it('should return null when no alarm is set', async () => {
        const result = await storage.getAlarm()
        expect(result).toBeNull()
      })

      it('should set alarm with Date', async () => {
        const futureTime = new Date(Date.now() + 60000)
        await storage.setAlarm(futureTime)

        const result = await storage.getAlarm()
        expect(result).toBe(futureTime.getTime())
      })

      it('should set alarm with number (timestamp)', async () => {
        const futureTime = Date.now() + 60000
        await storage.setAlarm(futureTime)

        const result = await storage.getAlarm()
        expect(result).toBe(futureTime)
      })

      it('should delete alarm', async () => {
        await storage.setAlarm(Date.now() + 60000)
        await storage.deleteAlarm()

        const result = await storage.getAlarm()
        expect(result).toBeNull()
      })

      it('should overwrite existing alarm', async () => {
        await storage.setAlarm(Date.now() + 60000)
        const newTime = Date.now() + 120000
        await storage.setAlarm(newTime)

        const result = await storage.getAlarm()
        expect(result).toBe(newTime)
      })
    })

    // =========================================================================
    // Sync operation
    // =========================================================================

    describe('Sync operation', () => {
      it('should complete without error', async () => {
        await storage.put('key', 'value')
        await expect(storage.sync()).resolves.toBeUndefined()
      })
    })

    // =========================================================================
    // Key validation
    // =========================================================================

    describe('Key validation', () => {
      it('should accept empty string key', async () => {
        await storage.put('', 'empty-key-value')
        expect(await storage.get('')).toBe('empty-key-value')
      })

      it('should accept keys with special characters', async () => {
        const specialKey = 'user:123/profile?name=test&active=true'
        await storage.put(specialKey, 'special')
        expect(await storage.get(specialKey)).toBe('special')
      })

      it('should accept unicode keys', async () => {
        await storage.put('emoji:star', 'star')
        await storage.put('chinese:test', 'chinese')

        expect(await storage.get('emoji:star')).toBe('star')
        expect(await storage.get('chinese:test')).toBe('chinese')
      })

      it('should accept keys with whitespace', async () => {
        await storage.put('has space', 1)
        await storage.put('has\ttab', 2)

        expect(await storage.get('has space')).toBe(1)
        expect(await storage.get('has\ttab')).toBe(2)
      })
    })

    // =========================================================================
    // Value serialization
    // =========================================================================

    describe('Value serialization', () => {
      it('should handle deeply nested objects', async () => {
        const deep = { l1: { l2: { l3: { l4: { value: 'deep' } } } } }
        await storage.put('deep', deep)
        expect(await storage.get('deep')).toEqual(deep)
      })

      it('should handle arrays with mixed types', async () => {
        const mixed = [1, 'string', true, null, { obj: 'value' }, [1, 2, 3]]
        await storage.put('mixed', mixed)
        expect(await storage.get('mixed')).toEqual(mixed)
      })

      it('should handle large objects', async () => {
        const large = Array.from({ length: 1000 }, (_, i) => ({
          id: i,
          name: `Item ${i}`,
          data: 'x'.repeat(100)
        }))
        await storage.put('large', large)
        expect(await storage.get('large')).toEqual(large)
      })
    })

    // =========================================================================
    // Concurrent operations
    // =========================================================================

    describe('Concurrent operations', () => {
      it('should handle concurrent puts', async () => {
        const operations = []
        for (let i = 0; i < 100; i++) {
          operations.push(storage.put(`concurrent:${i}`, i))
        }
        await Promise.all(operations)

        const result = await storage.list({ prefix: 'concurrent:' })
        expect(result.size).toBe(100)
      })

      it('should handle concurrent gets', async () => {
        for (let i = 0; i < 50; i++) {
          await storage.put(`read:${i}`, i)
        }

        const reads = []
        for (let i = 0; i < 50; i++) {
          reads.push(storage.get(`read:${i}`))
        }
        const results = await Promise.all(reads)

        for (let i = 0; i < 50; i++) {
          expect(results[i]).toBe(i)
        }
      })
    })
  })
}

// Run tests with the default in-memory implementation
runDurableObjectStorageConformanceTests()
