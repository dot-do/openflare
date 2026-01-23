// @openflare/utils - LRU Cache implementation

/**
 * Entry stored in the LRU cache
 */
export interface LRUCacheEntry<T = unknown> {
  key: string
  value: T
  type: string
  cachedAt: number
  ttl: number
}

/**
 * LRU Cache implementation for read-through caching
 * Improves performance for frequently accessed keys
 *
 * @example Basic usage
 * ```typescript
 * import { LRUCache } from '@openflare/utils';
 *
 * const cache = new LRUCache(1000); // max 1000 entries
 *
 * // Store a value with TTL (in seconds)
 * cache.set('user:123', 'text', userData, 300);
 *
 * // Retrieve value
 * const value = cache.get('user:123', 'text');
 *
 * // Invalidate
 * cache.invalidate('user:123');
 * ```
 */
export class LRUCache {
  private cache: Map<string, LRUCacheEntry> = new Map()
  private readonly maxSize: number

  constructor(maxSize: number = 1000) {
    this.maxSize = maxSize
  }

  /**
   * Generate cache key from key and type
   */
  private cacheKey(key: string, type: string): string {
    return `${key}:${type}`
  }

  /**
   * Get a cached value
   */
  get(key: string, type: string): unknown | undefined {
    const ck = this.cacheKey(key, type)
    const entry = this.cache.get(ck)

    if (!entry) {
      return undefined
    }

    // Check if cache entry has expired
    const now = Date.now()
    if (now - entry.cachedAt > entry.ttl * 1000) {
      this.cache.delete(ck)
      return undefined
    }

    // Move to end (most recently used) by re-inserting
    this.cache.delete(ck)
    this.cache.set(ck, entry)

    return entry.value
  }

  /**
   * Set a cached value with TTL
   */
  set(key: string, type: string, value: unknown, ttl: number): void {
    const ck = this.cacheKey(key, type)

    // Evict oldest entries if at capacity
    while (this.cache.size >= this.maxSize) {
      const oldest = this.cache.keys().next().value
      if (oldest) {
        this.cache.delete(oldest)
      }
    }

    this.cache.set(ck, {
      key,
      value,
      type,
      cachedAt: Date.now(),
      ttl
    })
  }

  /**
   * Invalidate cache entries for a key (all types)
   */
  invalidate(key: string): void {
    const types = ['text', 'json', 'arrayBuffer', 'stream']
    for (const type of types) {
      this.cache.delete(this.cacheKey(key, type))
    }
  }

  /**
   * Clear all cache entries
   */
  clear(): void {
    this.cache.clear()
  }

  /**
   * Get cache statistics
   */
  stats(): { size: number; maxSize: number } {
    return { size: this.cache.size, maxSize: this.maxSize }
  }
}
