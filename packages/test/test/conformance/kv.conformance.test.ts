/**
 * KV Namespace Conformance Tests
 *
 * These tests verify conformance to the Cloudflare Workers KVNamespace API.
 * They are designed to run against both OpenFlare and Cloudflare implementations.
 *
 * @see https://developers.cloudflare.com/kv/api/
 */

import { describe, it, expect, beforeEach } from 'vitest'

/**
 * Factory function to create a KV implementation for testing.
 */
interface KVFactory {
  createKV(): Promise<KVNamespaceInterface>
  cleanup(): Promise<void>
}

/**
 * KV list options
 */
interface KVListOptions {
  prefix?: string
  limit?: number
  cursor?: string
}

/**
 * KV get options
 */
interface KVGetOptions {
  type?: 'text' | 'json' | 'arrayBuffer' | 'stream'
  cacheTtl?: number
}

/**
 * KV put options
 */
interface KVPutOptions {
  expiration?: number
  expirationTtl?: number
  metadata?: Record<string, unknown>
}

/**
 * KV key info from list
 */
interface KVKeyInfo {
  name: string
  expiration?: number
  metadata?: unknown
}

/**
 * KV list result
 */
interface KVListResult {
  keys: KVKeyInfo[]
  list_complete: boolean
  cursor?: string
}

/**
 * Minimal interface matching KVNamespace
 */
interface KVNamespaceInterface {
  get(key: string, options?: KVGetOptions): Promise<string | unknown | ArrayBuffer | ReadableStream | null>
  getWithMetadata<Metadata = unknown>(
    key: string,
    options?: KVGetOptions
  ): Promise<{ value: string | unknown | null; metadata: Metadata | null }>
  put(
    key: string,
    value: string | ArrayBuffer | ArrayBufferView | ReadableStream,
    options?: KVPutOptions
  ): Promise<void>
  delete(key: string): Promise<void>
  list(options?: KVListOptions): Promise<KVListResult>
}

/**
 * In-memory KV implementation for testing
 */
class InMemoryKV implements KVNamespaceInterface {
  private data: Map<string, {
    value: ArrayBuffer
    expiration?: number
    metadata?: Record<string, unknown>
  }> = new Map()

  private isExpired(expiration?: number): boolean {
    if (expiration === undefined) return false
    const nowSeconds = Math.floor(Date.now() / 1000)
    return expiration <= nowSeconds
  }

  async get(key: string, options?: KVGetOptions): Promise<string | unknown | ArrayBuffer | ReadableStream | null> {
    const entry = this.data.get(key)
    if (!entry || this.isExpired(entry.expiration)) {
      if (entry) this.data.delete(key)
      return null
    }

    const type = options?.type || 'text'

    switch (type) {
      case 'text':
        return new TextDecoder().decode(entry.value)
      case 'json':
        return JSON.parse(new TextDecoder().decode(entry.value))
      case 'arrayBuffer':
        return entry.value.slice(0)
      case 'stream':
        return new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(entry.value))
            controller.close()
          }
        })
      default:
        return null
    }
  }

  async getWithMetadata<Metadata = unknown>(
    key: string,
    options?: KVGetOptions
  ): Promise<{ value: string | unknown | null; metadata: Metadata | null }> {
    const entry = this.data.get(key)
    if (!entry || this.isExpired(entry.expiration)) {
      if (entry) this.data.delete(key)
      return { value: null, metadata: null }
    }

    const type = options?.type || 'text'
    let value: string | unknown | null = null

    switch (type) {
      case 'text':
        value = new TextDecoder().decode(entry.value)
        break
      case 'json':
        value = JSON.parse(new TextDecoder().decode(entry.value))
        break
      case 'arrayBuffer':
        value = entry.value.slice(0)
        break
      case 'stream':
        value = new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(entry.value))
            controller.close()
          }
        })
        break
    }

    return {
      value,
      metadata: (entry.metadata as Metadata) || null
    }
  }

  async put(
    key: string,
    value: string | ArrayBuffer | ArrayBufferView | ReadableStream,
    options?: KVPutOptions
  ): Promise<void> {
    let buffer: ArrayBuffer

    if (typeof value === 'string') {
      buffer = new TextEncoder().encode(value).buffer as ArrayBuffer
    } else if (value instanceof ArrayBuffer) {
      buffer = value.slice(0)
    } else if (ArrayBuffer.isView(value)) {
      buffer = value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength)
    } else {
      // ReadableStream
      const reader = value.getReader()
      const chunks: Uint8Array[] = []
      let totalLength = 0

      while (true) {
        const { done, value: chunk } = await reader.read()
        if (done) break
        chunks.push(chunk)
        totalLength += chunk.length
      }

      buffer = new ArrayBuffer(totalLength)
      const view = new Uint8Array(buffer)
      let offset = 0
      for (const chunk of chunks) {
        view.set(chunk, offset)
        offset += chunk.length
      }
    }

    let expiration: number | undefined

    if (options?.expiration !== undefined) {
      expiration = options.expiration
    } else if (options?.expirationTtl !== undefined) {
      expiration = Math.floor(Date.now() / 1000) + options.expirationTtl
    }

    this.data.set(key, {
      value: buffer,
      expiration,
      metadata: options?.metadata
    })
  }

  async delete(key: string): Promise<void> {
    this.data.delete(key)
  }

  async list(options?: KVListOptions): Promise<KVListResult> {
    const prefix = options?.prefix || ''
    const limit = options?.limit || 1000
    const cursor = options?.cursor

    // Get and sort all keys
    let keys = Array.from(this.data.keys())
      .filter(k => k.startsWith(prefix))
      .filter(k => {
        const entry = this.data.get(k)
        return entry && !this.isExpired(entry.expiration)
      })
      .sort()

    // Apply cursor
    let startIndex = 0
    if (cursor) {
      const decoded = parseInt(cursor, 10)
      if (!isNaN(decoded)) {
        startIndex = decoded
      }
    }

    // Slice for pagination
    const slicedKeys = keys.slice(startIndex, startIndex + limit)
    const hasMore = startIndex + limit < keys.length

    // Build result
    const keyInfos: KVKeyInfo[] = slicedKeys.map(name => {
      const entry = this.data.get(name)!
      return {
        name,
        expiration: entry.expiration,
        metadata: entry.metadata
      }
    })

    return {
      keys: keyInfos,
      list_complete: !hasMore,
      cursor: hasMore ? String(startIndex + limit) : undefined
    }
  }
}

/**
 * Default factory using in-memory KV
 */
const defaultFactory: KVFactory = {
  async createKV() {
    return new InMemoryKV()
  },
  async cleanup() {}
}

/**
 * Run conformance tests against a KV implementation
 */
export function runKVConformanceTests(
  factory: KVFactory = defaultFactory,
  targetName: string = 'InMemory'
) {
  describe(`KV Namespace Conformance Tests [${targetName}]`, () => {
    let kv: KVNamespaceInterface

    beforeEach(async () => {
      kv = await factory.createKV()
    })

    // =========================================================================
    // Basic get/put operations
    // =========================================================================

    describe('Basic get/put operations', () => {
      it('should return null for non-existent keys', async () => {
        const result = await kv.get('non-existent')
        expect(result).toBeNull()
      })

      it('should store and retrieve string values', async () => {
        await kv.put('key', 'value')
        const result = await kv.get('key')
        expect(result).toBe('value')
      })

      it('should store and retrieve as text by default', async () => {
        await kv.put('text', 'hello world')
        const result = await kv.get('text')
        expect(result).toBe('hello world')
      })

      it('should store and retrieve as JSON', async () => {
        const obj = { name: 'test', count: 42 }
        await kv.put('json', JSON.stringify(obj))
        const result = await kv.get('json', { type: 'json' })
        expect(result).toEqual(obj)
      })

      it('should store and retrieve as ArrayBuffer', async () => {
        const data = new TextEncoder().encode('binary data')
        await kv.put('buffer', data)
        const result = await kv.get('buffer', { type: 'arrayBuffer' })
        expect(result).toBeInstanceOf(ArrayBuffer)
        expect(new TextDecoder().decode(result as ArrayBuffer)).toBe('binary data')
      })

      it('should store and retrieve as stream', async () => {
        await kv.put('stream', 'stream data')
        const result = await kv.get('stream', { type: 'stream' })
        expect(result).toBeInstanceOf(ReadableStream)

        const reader = (result as ReadableStream).getReader()
        const { value } = await reader.read()
        expect(new TextDecoder().decode(value)).toBe('stream data')
      })

      it('should overwrite existing values', async () => {
        await kv.put('key', 'first')
        await kv.put('key', 'second')
        expect(await kv.get('key')).toBe('second')
      })
    })

    // =========================================================================
    // Put options
    // =========================================================================

    describe('Put options', () => {
      it('should store with expiration timestamp', async () => {
        const futureExpiration = Math.floor(Date.now() / 1000) + 3600 // 1 hour from now
        await kv.put('expires', 'value', { expiration: futureExpiration })

        const { value, metadata } = await kv.getWithMetadata('expires')
        expect(value).toBe('value')
      })

      it('should store with expirationTtl', async () => {
        await kv.put('expires-ttl', 'value', { expirationTtl: 3600 })

        const result = await kv.get('expires-ttl')
        expect(result).toBe('value')
      })

      it('should store with metadata', async () => {
        await kv.put('with-meta', 'value', {
          metadata: { author: 'test', version: 1 }
        })

        const { value, metadata } = await kv.getWithMetadata<{ author: string; version: number }>('with-meta')
        expect(value).toBe('value')
        expect(metadata?.author).toBe('test')
        expect(metadata?.version).toBe(1)
      })

      it('should expire values based on TTL', async () => {
        // Set a value with 1 second TTL
        await kv.put('short-ttl', 'value', { expirationTtl: 1 })

        // Should be available immediately
        expect(await kv.get('short-ttl')).toBe('value')

        // Wait for expiration
        await new Promise(resolve => setTimeout(resolve, 1100))

        // Should be expired
        expect(await kv.get('short-ttl')).toBeNull()
      })
    })

    // =========================================================================
    // Delete operations
    // =========================================================================

    describe('Delete operations', () => {
      it('should delete existing key', async () => {
        await kv.put('toDelete', 'value')
        await kv.delete('toDelete')
        expect(await kv.get('toDelete')).toBeNull()
      })

      it('should not throw when deleting non-existent key', async () => {
        await expect(kv.delete('non-existent')).resolves.not.toThrow()
      })
    })

    // =========================================================================
    // List operations
    // =========================================================================

    describe('List operations', () => {
      beforeEach(async () => {
        await kv.put('user:1', 'Alice')
        await kv.put('user:2', 'Bob')
        await kv.put('user:3', 'Charlie')
        await kv.put('session:a', 'data-a')
        await kv.put('session:b', 'data-b')
      })

      it('should list all keys', async () => {
        const result = await kv.list()
        expect(result.keys.length).toBe(5)
        expect(result.list_complete).toBe(true)
      })

      it('should list keys with prefix', async () => {
        const result = await kv.list({ prefix: 'user:' })
        expect(result.keys.length).toBe(3)
        expect(result.keys.every(k => k.name.startsWith('user:'))).toBe(true)
      })

      it('should list keys with limit', async () => {
        const result = await kv.list({ limit: 2 })
        expect(result.keys.length).toBe(2)
        expect(result.list_complete).toBe(false)
        expect(result.cursor).toBeDefined()
      })

      it('should support pagination with cursor', async () => {
        const page1 = await kv.list({ limit: 2 })
        expect(page1.keys.length).toBe(2)
        expect(page1.list_complete).toBe(false)
        expect(page1.cursor).toBeDefined()

        const page2 = await kv.list({ limit: 2, cursor: page1.cursor })
        expect(page2.keys.length).toBe(2)
        expect(page2.list_complete).toBe(false)

        const page3 = await kv.list({ limit: 2, cursor: page2.cursor })
        expect(page3.keys.length).toBe(1)
        expect(page3.list_complete).toBe(true)
      })

      it('should return keys in sorted order', async () => {
        const result = await kv.list()
        const names = result.keys.map(k => k.name)
        const sorted = [...names].sort()
        expect(names).toEqual(sorted)
      })

      it('should include metadata in list results when present', async () => {
        await kv.put('meta-key', 'value', { metadata: { type: 'test' } })

        const result = await kv.list({ prefix: 'meta-' })
        expect(result.keys.length).toBe(1)
        expect(result.keys[0].metadata).toEqual({ type: 'test' })
      })

      it('should include expiration in list results when present', async () => {
        const expiration = Math.floor(Date.now() / 1000) + 3600
        await kv.put('exp-key', 'value', { expiration })

        const result = await kv.list({ prefix: 'exp-' })
        expect(result.keys.length).toBe(1)
        expect(result.keys[0].expiration).toBe(expiration)
      })
    })

    // =========================================================================
    // getWithMetadata
    // =========================================================================

    describe('getWithMetadata', () => {
      it('should return null value and metadata for non-existent key', async () => {
        const result = await kv.getWithMetadata('non-existent')
        expect(result.value).toBeNull()
        expect(result.metadata).toBeNull()
      })

      it('should return value with null metadata when no metadata stored', async () => {
        await kv.put('no-meta', 'value')
        const result = await kv.getWithMetadata('no-meta')
        expect(result.value).toBe('value')
        expect(result.metadata).toBeNull()
      })

      it('should return value with metadata', async () => {
        await kv.put('with-meta', 'value', {
          metadata: { key: 'data' }
        })
        const result = await kv.getWithMetadata<{ key: string }>('with-meta')
        expect(result.value).toBe('value')
        expect(result.metadata?.key).toBe('data')
      })

      it('should support type option', async () => {
        await kv.put('json-meta', JSON.stringify({ data: 'test' }), {
          metadata: { format: 'json' }
        })

        const result = await kv.getWithMetadata<{ format: string }>('json-meta', { type: 'json' })
        expect(result.value).toEqual({ data: 'test' })
        expect(result.metadata?.format).toBe('json')
      })
    })

    // =========================================================================
    // Input value types
    // =========================================================================

    describe('Input value types', () => {
      it('should accept string values', async () => {
        await kv.put('string', 'hello')
        expect(await kv.get('string')).toBe('hello')
      })

      it('should accept ArrayBuffer values', async () => {
        const buffer = new TextEncoder().encode('buffer').buffer
        await kv.put('buffer', buffer as ArrayBuffer)
        expect(await kv.get('buffer')).toBe('buffer')
      })

      it('should accept Uint8Array values', async () => {
        const uint8 = new Uint8Array([72, 101, 108, 108, 111]) // "Hello"
        await kv.put('uint8', uint8)
        expect(await kv.get('uint8')).toBe('Hello')
      })

      it('should accept ReadableStream values', async () => {
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('streamed'))
            controller.close()
          }
        })
        await kv.put('stream', stream)
        expect(await kv.get('stream')).toBe('streamed')
      })
    })

    // =========================================================================
    // Key validation
    // =========================================================================

    describe('Key validation', () => {
      it('should accept empty string key', async () => {
        await kv.put('', 'empty-key')
        expect(await kv.get('')).toBe('empty-key')
      })

      it('should accept long keys', async () => {
        const longKey = 'k'.repeat(512)
        await kv.put(longKey, 'value')
        expect(await kv.get(longKey)).toBe('value')
      })

      it('should accept keys with special characters', async () => {
        const specialKey = 'user/profile?id=123&name=test'
        await kv.put(specialKey, 'special')
        expect(await kv.get(specialKey)).toBe('special')
      })

      it('should accept unicode keys', async () => {
        await kv.put('unicode-key', 'unicode')
        await kv.put('key-with-chars', 'chars')
        expect(await kv.get('unicode-key')).toBe('unicode')
        expect(await kv.get('key-with-chars')).toBe('chars')
      })
    })

    // =========================================================================
    // Edge cases
    // =========================================================================

    describe('Edge cases', () => {
      it('should handle empty string values', async () => {
        await kv.put('empty', '')
        expect(await kv.get('empty')).toBe('')
      })

      it('should handle large values', async () => {
        const largeValue = 'x'.repeat(10000)
        await kv.put('large', largeValue)
        expect(await kv.get('large')).toBe(largeValue)
      })

      it('should handle JSON with special characters', async () => {
        const obj = { text: 'Hello\n\t"World"' }
        await kv.put('special-json', JSON.stringify(obj))
        expect(await kv.get('special-json', { type: 'json' })).toEqual(obj)
      })

      it('should handle binary data', async () => {
        const binary = new Uint8Array([0, 1, 2, 255, 254, 253])
        await kv.put('binary', binary)
        const result = await kv.get('binary', { type: 'arrayBuffer' }) as ArrayBuffer
        expect(new Uint8Array(result)).toEqual(binary)
      })
    })

    // =========================================================================
    // Concurrent operations
    // =========================================================================

    describe('Concurrent operations', () => {
      it('should handle concurrent puts', async () => {
        const operations = Array.from({ length: 50 }, (_, i) =>
          kv.put(`concurrent:${i}`, `value-${i}`)
        )
        await Promise.all(operations)

        const result = await kv.list({ prefix: 'concurrent:' })
        expect(result.keys.length).toBe(50)
      })

      it('should handle concurrent gets', async () => {
        for (let i = 0; i < 20; i++) {
          await kv.put(`read:${i}`, `value-${i}`)
        }

        const reads = Array.from({ length: 20 }, (_, i) =>
          kv.get(`read:${i}`)
        )
        const results = await Promise.all(reads)

        for (let i = 0; i < 20; i++) {
          expect(results[i]).toBe(`value-${i}`)
        }
      })
    })
  })
}

// Run tests with the default in-memory implementation
runKVConformanceTests()
