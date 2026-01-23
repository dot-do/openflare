import { describe, it, expect, beforeEach, vi } from 'vitest'
import { LRUCache } from '../src/lru-cache.js'

describe('LRUCache', () => {
  let cache: LRUCache

  beforeEach(() => {
    cache = new LRUCache(3) // Small cache for testing eviction
  })

  describe('set and get', () => {
    it('should store and retrieve values', () => {
      cache.set('key1', 'text', 'value1', 300)
      expect(cache.get('key1', 'text')).toBe('value1')
    })

    it('should return undefined for missing keys', () => {
      expect(cache.get('nonexistent', 'text')).toBeUndefined()
    })

    it('should handle different types for same key', () => {
      cache.set('key1', 'text', 'text-value', 300)
      cache.set('key1', 'json', { foo: 'bar' }, 300)

      expect(cache.get('key1', 'text')).toBe('text-value')
      expect(cache.get('key1', 'json')).toEqual({ foo: 'bar' })
    })
  })

  describe('TTL expiration', () => {
    it('should return undefined for expired entries', () => {
      vi.useFakeTimers()

      cache.set('key1', 'text', 'value1', 1) // 1 second TTL

      expect(cache.get('key1', 'text')).toBe('value1')

      vi.advanceTimersByTime(2000) // Advance 2 seconds

      expect(cache.get('key1', 'text')).toBeUndefined()

      vi.useRealTimers()
    })

    it('should keep entries within TTL', () => {
      vi.useFakeTimers()

      cache.set('key1', 'text', 'value1', 10) // 10 second TTL

      vi.advanceTimersByTime(5000) // Advance 5 seconds

      expect(cache.get('key1', 'text')).toBe('value1')

      vi.useRealTimers()
    })
  })

  describe('LRU eviction', () => {
    it('should evict oldest entry when at capacity', () => {
      cache.set('key1', 'text', 'value1', 300)
      cache.set('key2', 'text', 'value2', 300)
      cache.set('key3', 'text', 'value3', 300)

      // Cache is now full (3 items)
      expect(cache.get('key1', 'text')).toBe('value1')
      expect(cache.get('key2', 'text')).toBe('value2')
      expect(cache.get('key3', 'text')).toBe('value3')

      // Add a new item, should evict the oldest
      cache.set('key4', 'text', 'value4', 300)

      // key1 should be evicted (it was first in after LRU reordering from gets)
      expect(cache.get('key1', 'text')).toBeUndefined()
      expect(cache.get('key4', 'text')).toBe('value4')
    })

    it('should promote accessed entries (LRU behavior)', () => {
      cache.set('key1', 'text', 'value1', 300)
      cache.set('key2', 'text', 'value2', 300)
      cache.set('key3', 'text', 'value3', 300)

      // Access key1 to make it most recently used
      cache.get('key1', 'text')

      // Add new item - should evict key2 (oldest after key1 was accessed)
      cache.set('key4', 'text', 'value4', 300)

      expect(cache.get('key1', 'text')).toBe('value1')
      expect(cache.get('key2', 'text')).toBeUndefined()
    })
  })

  describe('invalidate', () => {
    it('should remove all types for a key', () => {
      cache.set('key1', 'text', 'text-value', 300)
      cache.set('key1', 'json', { foo: 'bar' }, 300)
      cache.set('key1', 'arrayBuffer', new ArrayBuffer(10), 300)

      cache.invalidate('key1')

      expect(cache.get('key1', 'text')).toBeUndefined()
      expect(cache.get('key1', 'json')).toBeUndefined()
      expect(cache.get('key1', 'arrayBuffer')).toBeUndefined()
    })

    it('should not affect other keys', () => {
      cache.set('key1', 'text', 'value1', 300)
      cache.set('key2', 'text', 'value2', 300)

      cache.invalidate('key1')

      expect(cache.get('key1', 'text')).toBeUndefined()
      expect(cache.get('key2', 'text')).toBe('value2')
    })
  })

  describe('clear', () => {
    it('should remove all entries', () => {
      cache.set('key1', 'text', 'value1', 300)
      cache.set('key2', 'text', 'value2', 300)

      cache.clear()

      expect(cache.get('key1', 'text')).toBeUndefined()
      expect(cache.get('key2', 'text')).toBeUndefined()
      expect(cache.stats().size).toBe(0)
    })
  })

  describe('stats', () => {
    it('should return correct size and maxSize', () => {
      expect(cache.stats()).toEqual({ size: 0, maxSize: 3 })

      cache.set('key1', 'text', 'value1', 300)
      cache.set('key2', 'text', 'value2', 300)

      expect(cache.stats()).toEqual({ size: 2, maxSize: 3 })
    })
  })
})
