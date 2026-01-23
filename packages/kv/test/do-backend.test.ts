import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * @openflare/kv - DO Backend Integration Tests
 *
 * These tests verify that KVNamespace uses Durable Objects as its backend storage.
 * The KV API should delegate all storage operations to DO storage.
 *
 * Architecture:
 *   KVNamespace -> StatelessDOState.storage -> DO storage.get/put/delete/list
 *
 * These tests are expected to FAIL initially (RED phase) because:
 * - KV currently uses in-memory Map storage
 * - KV does not accept StatelessDOState in constructor
 * - KV operations do not delegate to DO storage methods
 */

// Mock DO storage interface matching DurableObjectStorage
interface MockDOStorage {
  get<T>(key: string): Promise<T | undefined>
  get<T>(keys: string[]): Promise<Map<string, T>>
  put<T>(key: string, value: T): Promise<void>
  put<T>(entries: Map<string, T>): Promise<void>
  delete(key: string): Promise<boolean>
  delete(keys: string[]): Promise<number>
  list<T>(options?: { prefix?: string; limit?: number; start?: string; end?: string }): Promise<Map<string, T>>
}

// Mock StatelessDOState interface matching @openflare/do
interface MockStatelessDOState {
  id: { toString(): string }
  storage: MockDOStorage
}

/**
 * Create a mock StatelessDOState for testing
 */
function createMockDOState(): { state: MockStatelessDOState; storage: MockDOStorage } {
  const storage: MockDOStorage = {
    get: vi.fn().mockResolvedValue(undefined),
    put: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(true),
    list: vi.fn().mockResolvedValue(new Map()),
  }

  const state: MockStatelessDOState = {
    id: { toString: () => 'test-do-id' },
    storage,
  }

  return { state, storage }
}

describe('@openflare/kv - DO Backend Integration', () => {
  /**
   * Test Case 1: KVNamespace constructor accepts StatelessDOState
   *
   * The KV class should accept a StatelessDOState from @openflare/do
   * as its backing storage instead of using an in-memory Map.
   */
  describe('KVNamespace constructor accepts StatelessDOState', () => {
    it('should accept StatelessDOState in constructor options', async () => {
      const { state } = createMockDOState()

      // This import will need to be updated once KV supports DO backend
      const { KV } = await import('../src/index')

      // RED: This test FAILS because KV constructor does not accept state option
      // Expected: KV accepts { state: StatelessDOState } option
      // Actual: KV only accepts { cacheSize?: number } option
      const kv = new KV({ state } as any)

      // Verify the state was stored
      expect((kv as any)._state).toBe(state)
    })

    it('should throw if neither state nor standalone mode is specified', async () => {
      const { KV } = await import('../src/index')

      // RED: This test FAILS because KV currently works without state
      // Expected: KV should require either state or explicit standalone mode
      // Actual: KV works fine without any state
      expect(() => new KV({})).toThrow('KV requires a StatelessDOState or standalone mode')
    })

    it('should allow standalone mode for testing without DO', async () => {
      const { KV } = await import('../src/index')

      // RED: This test FAILS because KV does not have standalone option
      // Expected: KV accepts { standalone: true } for in-memory mode
      // Actual: KV always uses in-memory mode without this option
      const kv = new KV({ standalone: true } as any)

      expect(kv).toBeDefined()
      // In standalone mode, operations should still work
      await kv.put('key', 'value')
      const result = await kv.get('key')
      expect(result).toBe('value')
    })
  })

  /**
   * Test Case 2: KV.get() delegates to DO storage.get()
   *
   * When retrieving a value, KV should call the underlying DO storage.get()
   * method and transform the result according to the requested type.
   */
  describe('KV.get() delegates to DO storage.get()', () => {
    it('should call storage.get() when getting a value', async () => {
      const { state, storage } = createMockDOState()
      const mockValue = new TextEncoder().encode('test-value')
      ;(storage.get as any).mockResolvedValue(mockValue)

      const { KV } = await import('../src/index')

      // RED: This test FAILS because KV uses internal Map, not DO storage
      const kv = new KV({ state } as any)
      await kv.get('test-key')

      // Expected: storage.get should be called with the key
      // Actual: storage.get is never called
      expect(storage.get).toHaveBeenCalledWith('test-key')
    })

    it('should transform DO storage value to text by default', async () => {
      const { state, storage } = createMockDOState()
      const storedValue = new TextEncoder().encode('hello world')
      ;(storage.get as any).mockResolvedValue(storedValue)

      const { KV } = await import('../src/index')
      const kv = new KV({ state } as any)

      // RED: KV does not delegate to DO storage
      const result = await kv.get('text-key')

      expect(storage.get).toHaveBeenCalledWith('text-key')
      expect(result).toBe('hello world')
    })

    it('should transform DO storage value to JSON when type is "json"', async () => {
      const { state, storage } = createMockDOState()
      const jsonData = { foo: 'bar', count: 42 }
      const storedValue = new TextEncoder().encode(JSON.stringify(jsonData))
      ;(storage.get as any).mockResolvedValue(storedValue)

      const { KV } = await import('../src/index')
      const kv = new KV({ state } as any)

      // RED: KV does not delegate to DO storage
      const result = await kv.get('json-key', { type: 'json' })

      expect(storage.get).toHaveBeenCalledWith('json-key')
      expect(result).toEqual(jsonData)
    })

    it('should return ArrayBuffer when type is "arrayBuffer"', async () => {
      const { state, storage } = createMockDOState()
      const binaryData = new Uint8Array([1, 2, 3, 4, 5])
      ;(storage.get as any).mockResolvedValue(binaryData.buffer)

      const { KV } = await import('../src/index')
      const kv = new KV({ state } as any)

      // RED: KV does not delegate to DO storage
      const result = await kv.get('buffer-key', { type: 'arrayBuffer' })

      expect(storage.get).toHaveBeenCalledWith('buffer-key')
      expect(result).toBeInstanceOf(ArrayBuffer)
    })

    it('should return null when DO storage returns undefined', async () => {
      const { state, storage } = createMockDOState()
      ;(storage.get as any).mockResolvedValue(undefined)

      const { KV } = await import('../src/index')
      const kv = new KV({ state } as any)

      // RED: KV does not delegate to DO storage
      const result = await kv.get('missing-key')

      expect(storage.get).toHaveBeenCalledWith('missing-key')
      expect(result).toBeNull()
    })
  })

  /**
   * Test Case 3: KV.put() delegates to DO storage.put()
   *
   * When storing a value, KV should serialize the value appropriately
   * and call the underlying DO storage.put() method.
   */
  describe('KV.put() delegates to DO storage.put()', () => {
    it('should call storage.put() when storing a string value', async () => {
      const { state, storage } = createMockDOState()

      const { KV } = await import('../src/index')
      const kv = new KV({ state } as any)

      // RED: This test FAILS because KV uses internal Map, not DO storage
      await kv.put('string-key', 'string-value')

      // Expected: storage.put should be called
      // Actual: storage.put is never called
      expect(storage.put).toHaveBeenCalled()
      // Verify the key and serialized value
      const [key, value] = (storage.put as any).mock.calls[0]
      expect(key).toBe('string-key')
      // Value should be serialized as ArrayBuffer or Uint8Array
      expect(value).toBeDefined()
    })

    it('should call storage.put() with ArrayBuffer value', async () => {
      const { state, storage } = createMockDOState()

      const { KV } = await import('../src/index')
      const kv = new KV({ state } as any)
      const buffer = new ArrayBuffer(8)

      // RED: KV does not delegate to DO storage
      await kv.put('buffer-key', buffer)

      expect(storage.put).toHaveBeenCalled()
    })

    it('should store metadata alongside the value in DO storage', async () => {
      const { state, storage } = createMockDOState()

      const { KV } = await import('../src/index')
      const kv = new KV({ state } as any)
      const metadata = { version: 1, author: 'test' }

      // RED: KV does not delegate to DO storage with metadata
      await kv.put('meta-key', 'meta-value', { metadata })

      // Expected: storage.put should be called with key and compound value
      // The compound value should include both the value and metadata
      expect(storage.put).toHaveBeenCalled()
      const [key] = (storage.put as any).mock.calls[0]
      expect(key).toBe('meta-key')
    })

    it('should store expiration in DO storage', async () => {
      const { state, storage } = createMockDOState()

      const { KV } = await import('../src/index')
      const kv = new KV({ state } as any)
      const expiration = Math.floor(Date.now() / 1000) + 3600

      // RED: KV does not delegate to DO storage with expiration
      await kv.put('exp-key', 'exp-value', { expiration })

      expect(storage.put).toHaveBeenCalled()
    })
  })

  /**
   * Test Case 4: KV.delete() delegates to DO storage.delete()
   *
   * When deleting a key, KV should call the underlying DO storage.delete() method.
   */
  describe('KV.delete() delegates to DO storage.delete()', () => {
    it('should call storage.delete() when deleting a key', async () => {
      const { state, storage } = createMockDOState()

      const { KV } = await import('../src/index')
      const kv = new KV({ state } as any)

      // RED: This test FAILS because KV uses internal Map, not DO storage
      await kv.delete('delete-key')

      // Expected: storage.delete should be called with the key
      // Actual: storage.delete is never called
      expect(storage.delete).toHaveBeenCalledWith('delete-key')
    })

    it('should handle non-existent key deletion gracefully', async () => {
      const { state, storage } = createMockDOState()
      ;(storage.delete as any).mockResolvedValue(false)

      const { KV } = await import('../src/index')
      const kv = new KV({ state } as any)

      // RED: KV does not delegate to DO storage
      await kv.delete('non-existent-key')

      expect(storage.delete).toHaveBeenCalledWith('non-existent-key')
    })

    it('should also delete metadata entry when deleting a key', async () => {
      const { state, storage } = createMockDOState()

      const { KV } = await import('../src/index')
      const kv = new KV({ state } as any)

      // First put a value with metadata
      await kv.put('meta-key', 'meta-value', { metadata: { test: true } })

      // RED: KV does not delegate to DO storage
      await kv.delete('meta-key')

      // storage.delete should clean up both value and metadata
      expect(storage.delete).toHaveBeenCalled()
    })
  })

  /**
   * Test Case 5: KV.list() delegates to DO storage.list()
   *
   * When listing keys, KV should call the underlying DO storage.list() method
   * with the appropriate options and transform the results.
   */
  describe('KV.list() delegates to DO storage.list()', () => {
    it('should call storage.list() when listing keys', async () => {
      const { state, storage } = createMockDOState()
      const mockEntries = new Map([
        ['key1', { value: 'v1' }],
        ['key2', { value: 'v2' }],
      ])
      ;(storage.list as any).mockResolvedValue(mockEntries)

      const { KV } = await import('../src/index')
      const kv = new KV({ state } as any)

      // RED: This test FAILS because KV uses internal Map, not DO storage
      await kv.list()

      // Expected: storage.list should be called
      // Actual: storage.list is never called
      expect(storage.list).toHaveBeenCalled()
    })

    it('should pass prefix option to storage.list()', async () => {
      const { state, storage } = createMockDOState()
      ;(storage.list as any).mockResolvedValue(new Map())

      const { KV } = await import('../src/index')
      const kv = new KV({ state } as any)

      // RED: KV does not delegate to DO storage
      await kv.list({ prefix: 'user:' })

      expect(storage.list).toHaveBeenCalledWith(
        expect.objectContaining({ prefix: 'user:' })
      )
    })

    it('should pass limit option to storage.list()', async () => {
      const { state, storage } = createMockDOState()
      ;(storage.list as any).mockResolvedValue(new Map())

      const { KV } = await import('../src/index')
      const kv = new KV({ state } as any)

      // RED: KV does not delegate to DO storage
      await kv.list({ limit: 10 })

      expect(storage.list).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 10 })
      )
    })

    it('should transform storage.list() results to KVListResult format', async () => {
      const { state, storage } = createMockDOState()
      // Mock DO storage returns Map<string, StoredEntry>
      const mockEntries = new Map([
        ['key1', { value: new Uint8Array([1, 2, 3]), expiration: 1234567890 }],
        ['key2', { value: new Uint8Array([4, 5, 6]), metadata: { type: 'test' } }],
      ])
      ;(storage.list as any).mockResolvedValue(mockEntries)

      const { KV } = await import('../src/index')
      const kv = new KV({ state } as any)

      // RED: KV does not delegate to DO storage
      const result = await kv.list()

      expect(storage.list).toHaveBeenCalled()
      // Result should be in KVListResult format
      expect(result).toHaveProperty('keys')
      expect(result).toHaveProperty('list_complete')
      expect(Array.isArray(result.keys)).toBe(true)
    })

    it('should handle pagination with cursor correctly', async () => {
      const { state, storage } = createMockDOState()
      // First page
      const page1 = new Map([
        ['key1', { value: 'v1' }],
        ['key2', { value: 'v2' }],
      ])
      // Second page
      const page2 = new Map([
        ['key3', { value: 'v3' }],
      ])
      ;(storage.list as any)
        .mockResolvedValueOnce(page1)
        .mockResolvedValueOnce(page2)

      const { KV } = await import('../src/index')
      const kv = new KV({ state } as any)

      // RED: KV does not delegate to DO storage
      const first = await kv.list({ limit: 2 })
      expect(storage.list).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 2 })
      )

      // Use cursor for next page
      if (first.cursor) {
        await kv.list({ cursor: first.cursor })
        // Second call should use startAfter based on cursor
        expect(storage.list).toHaveBeenCalledTimes(2)
      }
    })
  })
})

/**
 * Additional edge case tests for DO backend integration
 */
describe('@openflare/kv - DO Backend Edge Cases', () => {
  it('should handle DO storage errors gracefully', async () => {
    const { state, storage } = createMockDOState()
    ;(storage.get as any).mockRejectedValue(new Error('DO storage error'))

    const { KV } = await import('../src/index')
    const kv = new KV({ state } as any)

    // RED: KV does not use DO storage, so this error path is never hit
    await expect(kv.get('error-key')).rejects.toThrow('DO storage error')
  })

  it('should propagate DO transaction semantics', async () => {
    const { state } = createMockDOState()

    const { KV } = await import('../src/index')
    const kv = new KV({ state } as any)

    // RED: KV does not expose DO transaction capabilities
    // Expected: KV should have a way to access underlying DO transactions
    expect((kv as any).transaction).toBeDefined()
  })

  it('should maintain consistency with DO storage state', async () => {
    const { state, storage } = createMockDOState()

    // Simulate external modification to DO storage
    const externalValue = new TextEncoder().encode('external-value')
    ;(storage.get as any).mockResolvedValue(externalValue)

    const { KV } = await import('../src/index')
    const kv = new KV({ state } as any)

    // RED: KV uses local cache, not live DO storage
    // If DO storage is modified externally, KV should see the change
    const result = await kv.get('external-key')

    expect(storage.get).toHaveBeenCalledWith('external-key')
    expect(result).toBe('external-value')
  })
})
