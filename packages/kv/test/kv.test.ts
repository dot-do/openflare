import { describe, it, expect, beforeEach } from 'vitest'
import { createKV, KV } from '../src/index'

/**
 * @openflare/kv - Tests for KVNamespace interface compatibility
 *
 * These tests verify that our implementation matches the Cloudflare KVNamespace interface:
 * - get(key, options?) - retrieve a value
 * - put(key, value, options?) - store a value
 * - delete(key) - remove a value
 * - list(options?) - list keys
 * - getWithMetadata(key, options?) - retrieve value with metadata
 */

// Use the KV type from our implementation
type KVNamespace = KV

describe('@openflare/kv - KVNamespace Interface', () => {
  let kv: KVNamespace

  beforeEach(() => {
    // Create KV in standalone mode for testing
    kv = createKV({ standalone: true })
  })

  describe('get()', () => {
    it('should return null for non-existent keys', async () => {
      kv = createKV({ standalone: true })
      const result = await kv.get('non-existent-key')
      expect(result).toBeNull()
    })

    it('should return string value by default', async () => {
      kv = createKV({ standalone: true })
      await kv.put('test-key', 'test-value')
      const result = await kv.get('test-key')
      expect(result).toBe('test-value')
    })

    it('should return text when type is "text"', async () => {
      kv = createKV({ standalone: true })
      await kv.put('text-key', 'hello world')
      const result = await kv.get('text-key', { type: 'text' })
      expect(result).toBe('hello world')
    })

    it('should return parsed JSON when type is "json"', async () => {
      kv = createKV({ standalone: true })
      await kv.put('json-key', JSON.stringify({ foo: 'bar' }))
      const result = await kv.get('json-key', { type: 'json' })
      expect(result).toEqual({ foo: 'bar' })
    })

    it('should return ArrayBuffer when type is "arrayBuffer"', async () => {
      kv = createKV({ standalone: true })
      const data = new TextEncoder().encode('binary data')
      await kv.put('buffer-key', data)
      const result = await kv.get('buffer-key', { type: 'arrayBuffer' })
      expect(result).toBeInstanceOf(ArrayBuffer)
    })

    it('should return ReadableStream when type is "stream"', async () => {
      kv = createKV({ standalone: true })
      await kv.put('stream-key', 'streaming data')
      const result = await kv.get('stream-key', { type: 'stream' })
      expect(result).toBeInstanceOf(ReadableStream)
    })

    it('should respect cacheTtl option', async () => {
      kv = createKV({ standalone: true })
      await kv.put('cached-key', 'cached-value')
      // cacheTtl is a hint to the runtime, implementation should accept it
      const result = await kv.get('cached-key', { cacheTtl: 60 })
      expect(result).toBe('cached-value')
    })
  })

  describe('put()', () => {
    it('should store a string value', async () => {
      kv = createKV({ standalone: true })
      await kv.put('string-key', 'string-value')
      const result = await kv.get('string-key')
      expect(result).toBe('string-value')
    })

    it('should store an ArrayBuffer value', async () => {
      kv = createKV({ standalone: true })
      const buffer = new ArrayBuffer(8)
      await kv.put('buffer-key', buffer)
      const result = await kv.get('buffer-key', { type: 'arrayBuffer' })
      expect(result).toBeInstanceOf(ArrayBuffer)
    })

    it('should store with expiration timestamp', async () => {
      kv = createKV({ standalone: true })
      const futureExpiration = Math.floor(Date.now() / 1000) + 3600
      await kv.put('expiring-key', 'expiring-value', { expiration: futureExpiration })
      const result = await kv.get('expiring-key')
      expect(result).toBe('expiring-value')
    })

    it('should store with expirationTtl', async () => {
      kv = createKV({ standalone: true })
      await kv.put('ttl-key', 'ttl-value', { expirationTtl: 3600 })
      const result = await kv.get('ttl-key')
      expect(result).toBe('ttl-value')
    })

    it('should store with metadata', async () => {
      kv = createKV({ standalone: true })
      const metadata = { version: 1, author: 'test' }
      await kv.put('meta-key', 'meta-value', { metadata })
      const result = await kv.getWithMetadata('meta-key')
      expect(result.value).toBe('meta-value')
      expect(result.metadata).toEqual(metadata)
    })

    it('should overwrite existing values', async () => {
      kv = createKV({ standalone: true })
      await kv.put('overwrite-key', 'original')
      await kv.put('overwrite-key', 'updated')
      const result = await kv.get('overwrite-key')
      expect(result).toBe('updated')
    })
  })

  describe('delete()', () => {
    it('should remove an existing key', async () => {
      kv = createKV({ standalone: true })
      await kv.put('delete-key', 'delete-value')
      await kv.delete('delete-key')
      const result = await kv.get('delete-key')
      expect(result).toBeNull()
    })

    it('should not throw when deleting non-existent key', async () => {
      kv = createKV({ standalone: true })
      await expect(kv.delete('non-existent')).resolves.toBeUndefined()
    })
  })

  describe('list()', () => {
    it('should return empty list when no keys exist', async () => {
      kv = createKV({ standalone: true })
      const result = await kv.list()
      expect(result.keys).toEqual([])
      expect(result.list_complete).toBe(true)
    })

    it('should list all keys', async () => {
      kv = createKV({ standalone: true })
      await kv.put('key1', 'value1')
      await kv.put('key2', 'value2')
      await kv.put('key3', 'value3')
      const result = await kv.list()
      expect(result.keys.length).toBe(3)
      expect(result.keys.map(k => k.name)).toContain('key1')
      expect(result.keys.map(k => k.name)).toContain('key2')
      expect(result.keys.map(k => k.name)).toContain('key3')
    })

    it('should filter by prefix', async () => {
      kv = createKV({ standalone: true })
      await kv.put('prefix:a', 'value-a')
      await kv.put('prefix:b', 'value-b')
      await kv.put('other:c', 'value-c')
      const result = await kv.list({ prefix: 'prefix:' })
      expect(result.keys.length).toBe(2)
      expect(result.keys.map(k => k.name)).toContain('prefix:a')
      expect(result.keys.map(k => k.name)).toContain('prefix:b')
    })

    it('should respect limit option', async () => {
      kv = createKV({ standalone: true })
      await kv.put('key1', 'value1')
      await kv.put('key2', 'value2')
      await kv.put('key3', 'value3')
      const result = await kv.list({ limit: 2 })
      expect(result.keys.length).toBe(2)
      expect(result.list_complete).toBe(false)
      expect(result.cursor).toBeDefined()
    })

    it('should paginate with cursor', async () => {
      kv = createKV({ standalone: true })
      await kv.put('key1', 'value1')
      await kv.put('key2', 'value2')
      await kv.put('key3', 'value3')

      const first = await kv.list({ limit: 2 })
      expect(first.keys.length).toBe(2)

      const second = await kv.list({ cursor: first.cursor })
      expect(second.keys.length).toBe(1)
      expect(second.list_complete).toBe(true)
    })

    it('should include expiration in key info', async () => {
      kv = createKV({ standalone: true })
      const expiration = Math.floor(Date.now() / 1000) + 3600
      await kv.put('exp-key', 'exp-value', { expiration })
      const result = await kv.list()
      const key = result.keys.find(k => k.name === 'exp-key')
      expect(key?.expiration).toBe(expiration)
    })

    it('should include metadata in key info', async () => {
      kv = createKV({ standalone: true })
      const metadata = { type: 'test' }
      await kv.put('meta-key', 'meta-value', { metadata })
      const result = await kv.list()
      const key = result.keys.find(k => k.name === 'meta-key')
      expect(key?.metadata).toEqual(metadata)
    })
  })

  describe('getWithMetadata()', () => {
    it('should return value and metadata together', async () => {
      kv = createKV({ standalone: true })
      const metadata = { version: 2, tags: ['important'] }
      await kv.put('combined-key', 'combined-value', { metadata })
      const result = await kv.getWithMetadata('combined-key')
      expect(result.value).toBe('combined-value')
      expect(result.metadata).toEqual(metadata)
    })

    it('should return null metadata when none was set', async () => {
      kv = createKV({ standalone: true })
      await kv.put('no-meta-key', 'no-meta-value')
      const result = await kv.getWithMetadata('no-meta-key')
      expect(result.value).toBe('no-meta-value')
      expect(result.metadata).toBeNull()
    })

    it('should return nulls for non-existent key', async () => {
      kv = createKV({ standalone: true })
      const result = await kv.getWithMetadata('non-existent')
      expect(result.value).toBeNull()
      expect(result.metadata).toBeNull()
    })

    it('should support type option', async () => {
      kv = createKV({ standalone: true })
      await kv.put('json-meta-key', JSON.stringify({ data: 'test' }), { metadata: { type: 'json' } })
      const result = await kv.getWithMetadata('json-meta-key', { type: 'json' })
      expect(result.value).toEqual({ data: 'test' })
    })

    it('should type metadata correctly', async () => {
      kv = createKV({ standalone: true })
      interface CustomMeta {
        version: number
        author: string
      }
      const metadata: CustomMeta = { version: 1, author: 'tester' }
      await kv.put('typed-key', 'typed-value', { metadata })
      const result = await kv.getWithMetadata<CustomMeta>('typed-key')
      expect(result.metadata?.version).toBe(1)
      expect(result.metadata?.author).toBe('tester')
    })
  })
})
