// @openflare/kv - KV class implementation

import { LRUCache, StreamReader, binarySearchGreater, binarySearchPrefix } from '@openflare/utils'
import type {
  KVGetOptions,
  KVPutOptions,
  KVListOptions,
  KVKeyInfo,
  KVListResult,
  KVOptions,
  StorageEntry,
  StatelessDOState,
  KVNamespace
} from './types.js'

/**
 * KVNamespace implementation using DO storage or in-memory storage
 * Fully compatible with Cloudflare Workers KVNamespace interface
 *
 * Features:
 * - DO storage backend for persistent storage in Durable Objects
 * - Standalone mode with in-memory storage for testing
 * - LRU cache layer for optimized read performance
 * - Efficient list pagination with cursor-based iteration
 * - Automatic expiration handling
 *
 * @example Basic key-value operations
 * ```typescript
 * const kv = new KV({ standalone: true });
 *
 * // Store text
 * await kv.put('greeting', 'Hello, World!');
 *
 * // Retrieve text
 * const greeting = await kv.get('greeting');
 * console.log(greeting); // 'Hello, World!'
 *
 * // Store JSON
 * await kv.put('user', JSON.stringify({ id: 1, name: 'Alice' }));
 *
 * // Retrieve as JSON
 * const user = await kv.get('user', { type: 'json' });
 * console.log(user.name); // 'Alice'
 *
 * // Delete a key
 * await kv.delete('greeting');
 * ```
 *
 * @example Working with binary data
 * ```typescript
 * const kv = new KV({ standalone: true });
 *
 * // Store ArrayBuffer
 * const data = new Uint8Array([1, 2, 3, 4]).buffer;
 * await kv.put('binary', data);
 *
 * // Retrieve as ArrayBuffer
 * const retrieved = await kv.get('binary', { type: 'arrayBuffer' });
 * console.log(new Uint8Array(retrieved)); // [1, 2, 3, 4]
 *
 * // Retrieve as stream
 * const stream = await kv.get('binary', { type: 'stream' });
 * ```
 *
 * @example Using cache for performance
 * ```typescript
 * const kv = new KV({ standalone: true, cacheSize: 5000 });
 *
 * // First read hits storage
 * const value1 = await kv.get('hot-key', { cacheTtl: 300 });
 *
 * // Subsequent reads hit LRU cache (much faster)
 * const value2 = await kv.get('hot-key', { cacheTtl: 300 });
 * ```
 */
export class KV implements KVNamespace {
  private storage: Map<string, StorageEntry> = new Map()
  private cache: LRUCache
  private sortedKeysCache: { keys: string[]; invalidated: boolean } = { keys: [], invalidated: true }

  /** @internal */
  _state?: StatelessDOState
  private readonly standalone: boolean

  constructor(options?: KVOptions) {
    // Check if state or standalone mode is specified
    if (!options?.state && !options?.standalone) {
      throw new Error('KV requires a StatelessDOState or standalone mode')
    }

    this._state = options?.state
    this.standalone = options?.standalone ?? false
    this.cache = new LRUCache(options?.cacheSize ?? 1000)
  }

  /**
   * Expose transaction for DO transaction semantics
   */
  get transaction() {
    return this._state?.storage
  }

  /**
   * Check if a key has expired
   */
  private isExpired(entry: StorageEntry): boolean {
    if (entry.expiration === undefined) {
      return false
    }
    const nowSeconds = Math.floor(Date.now() / 1000)
    return entry.expiration <= nowSeconds
  }

  /**
   * Clean up expired entries (called on read operations)
   */
  private cleanExpired(key: string): void {
    const entry = this.storage.get(key)
    if (entry && this.isExpired(entry)) {
      this.storage.delete(key)
      this.cache.invalidate(key)
      this.sortedKeysCache.invalidated = true
    }
  }

  /**
   * Invalidate sorted keys cache on mutations
   */
  private invalidateSortedKeys(): void {
    this.sortedKeysCache.invalidated = true
  }

  /**
   * Get sorted keys for list operations (cached for performance)
   */
  private getSortedKeys(): string[] {
    if (this.sortedKeysCache.invalidated) {
      this.sortedKeysCache.keys = Array.from(this.storage.keys()).sort()
      this.sortedKeysCache.invalidated = false
    }
    return this.sortedKeysCache.keys
  }

  /**
   * Get a value by key
   * Uses LRU cache when cacheTtl is specified
   */
  async get(key: string, options?: KVGetOptions): Promise<string | unknown | ArrayBuffer | ReadableStream | null> {
    const type = options?.type || 'text'
    const cacheTtl = options?.cacheTtl

    // Check LRU cache first if cacheTtl was previously used
    if (cacheTtl && cacheTtl > 0) {
      const cached = this.cache.get(key, type)
      if (cached !== undefined) {
        return cached
      }
    }

    let entry: StorageEntry | undefined

    // Use DO storage if available, otherwise use in-memory storage
    if (this._state) {
      const stored = await this._state.storage.get<Uint8Array | ArrayBuffer | StorageEntry>(key)
      if (stored === undefined) {
        return null
      }

      // Handle different stored value types
      if (stored instanceof Uint8Array) {
        entry = { value: stored.buffer.slice(stored.byteOffset, stored.byteOffset + stored.byteLength) as ArrayBuffer }
      } else if (stored instanceof ArrayBuffer) {
        entry = { value: stored }
      } else if (typeof stored === 'object' && stored !== null && 'value' in stored) {
        // It's a StorageEntry with metadata/expiration
        entry = stored as StorageEntry
      } else {
        // Try to handle as raw value
        entry = { value: stored as ArrayBuffer }
      }

      // Check expiration for DO-stored entries
      // entry is guaranteed to be defined here due to the if-else chain above
      if (entry!.expiration !== undefined) {
        const nowSeconds = Math.floor(Date.now() / 1000)
        if (entry!.expiration <= nowSeconds) {
          await this._state.storage.delete(key)
          return null
        }
      }
    } else {
      this.cleanExpired(key)
      entry = this.storage.get(key)
    }

    if (!entry) {
      return null
    }

    let result: string | unknown | ArrayBuffer | ReadableStream | null

    switch (type) {
      case 'text': {
        const decoder = new TextDecoder()
        result = decoder.decode(entry.value)
        break
      }
      case 'json': {
        const decoder = new TextDecoder()
        const text = decoder.decode(entry.value)
        result = JSON.parse(text)
        break
      }
      case 'arrayBuffer': {
        // Return a copy to prevent mutation
        result = entry.value.slice(0)
        break
      }
      case 'stream': {
        const buffer = entry.value.slice(0)
        result = new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(buffer))
            controller.close()
          }
        })
        break
      }
      default:
        result = null
    }

    // Store in cache if cacheTtl specified (except streams which can't be re-read)
    if (cacheTtl && cacheTtl > 0 && type !== 'stream' && result !== null) {
      this.cache.set(key, type, result, cacheTtl)
    }

    return result
  }

  /**
   * Store a value
   * Invalidates cache and sorted keys cache on write
   */
  async put(
    key: string,
    value: string | ArrayBuffer | ArrayBufferView | ReadableStream,
    options?: KVPutOptions
  ): Promise<void> {
    // Use StreamReader for consistent input handling
    const buffer = await StreamReader.toArrayBuffer(value)

    let expiration: number | undefined

    if (options?.expiration !== undefined) {
      expiration = options.expiration
    } else if (options?.expirationTtl !== undefined) {
      expiration = Math.floor(Date.now() / 1000) + options.expirationTtl
    }

    const entry: StorageEntry = {
      value: buffer,
      expiration,
      metadata: options?.metadata
    }

    // Invalidate cache for this key before updating
    this.cache.invalidate(key)

    // Use DO storage if available, otherwise use in-memory storage
    if (this._state) {
      await this._state.storage.put(key, entry)
    } else {
      // Track if this is a new key
      const isNewKey = !this.storage.has(key)

      this.storage.set(key, entry)

      // Only invalidate sorted keys cache if adding a new key
      if (isNewKey) {
        this.invalidateSortedKeys()
      }
    }
  }

  /**
   * Delete a key
   * Invalidates cache and sorted keys cache on delete
   */
  async delete(key: string): Promise<void> {
    this.cache.invalidate(key)

    // Use DO storage if available, otherwise use in-memory storage
    if (this._state) {
      await this._state.storage.delete(key)
    } else {
      const existed = this.storage.has(key)
      this.storage.delete(key)

      if (existed) {
        this.invalidateSortedKeys()
      }
    }
  }

  /**
   * List keys with optimized pagination
   * Uses cached sorted keys for better performance on repeated list operations
   */
  async list(options?: KVListOptions): Promise<KVListResult> {
    const prefix = options?.prefix || ''
    const limit = options?.limit || 1000
    const cursor = options?.cursor

    // Use DO storage if available
    if (this._state) {
      // Build DO storage list options
      const doListOptions: { prefix?: string; limit?: number; start?: string } = {}

      if (prefix) {
        doListOptions.prefix = prefix
      }

      doListOptions.limit = limit

      // Use cursor as the start key (exclusive)
      if (cursor && cursor.startsWith('key:')) {
        const lastKey = cursor.slice(4)
        // Use start option - DO storage list with start is inclusive, so we need to handle it
        doListOptions.start = lastKey
      }

      const entries = await this._state.storage.list<StorageEntry>(doListOptions)

      // Convert Map entries to KVKeyInfo array
      const keys: KVKeyInfo[] = []
      const nowSeconds = Math.floor(Date.now() / 1000)
      let skipFirst = cursor && cursor.startsWith('key:')

      for (const [key, entry] of entries) {
        // Skip the first entry if we're using a cursor (it's the last key from previous page)
        if (skipFirst && cursor && key === cursor.slice(4)) {
          skipFirst = false
          continue
        }
        skipFirst = false

        // Skip expired entries
        if (entry?.expiration !== undefined && entry.expiration <= nowSeconds) {
          continue
        }

        // Stop if we have enough keys
        if (keys.length >= limit) {
          break
        }

        keys.push({
          name: key,
          expiration: entry?.expiration,
          metadata: entry?.metadata
        })
      }

      // If we got exactly the limit, there may be more
      // We can't know for sure without another query, so assume there could be more
      const hasMore = keys.length === limit

      // Generate cursor for next page
      let nextCursor: string | undefined
      if (hasMore && keys.length > 0) {
        nextCursor = `key:${keys[keys.length - 1].name}`
      }

      return {
        keys,
        list_complete: !hasMore,
        cursor: nextCursor
      }
    }

    // In-memory storage path (standalone mode)
    // Batch clean expired entries for all keys in a single pass
    const keysToDelete: string[] = []
    for (const [key, entry] of this.storage.entries()) {
      if (this.isExpired(entry)) {
        keysToDelete.push(key)
      }
    }

    // Delete expired entries
    if (keysToDelete.length > 0) {
      for (const key of keysToDelete) {
        this.storage.delete(key)
        this.cache.invalidate(key)
      }
      this.invalidateSortedKeys()
    }

    // Use cached sorted keys for efficient iteration
    const sortedKeys = this.getSortedKeys()

    // Use cursor-based pagination with binary search for efficiency
    // Cursor format: "key:<last_key>" for key-based cursor, or index for legacy support
    let startIndex = 0

    if (cursor) {
      if (cursor.startsWith('key:')) {
        // Key-based cursor: find position using binary search (shared utility)
        const lastKey = cursor.slice(4)
        startIndex = binarySearchGreater(sortedKeys, lastKey, prefix)
      } else {
        // Legacy numeric cursor support
        const numericCursor = parseInt(cursor, 10)
        if (!isNaN(numericCursor)) {
          startIndex = numericCursor
        }
      }
    } else if (prefix) {
      // Use binary search to find first key with prefix (shared utility)
      startIndex = binarySearchPrefix(sortedKeys, prefix)
    }

    // Collect matching keys with limit
    const keys: KVKeyInfo[] = []
    let scannedCount = 0

    for (let i = startIndex; i < sortedKeys.length && keys.length < limit; i++) {
      const key = sortedKeys[i]

      // Stop if we've moved past the prefix
      if (prefix && !key.startsWith(prefix)) {
        break
      }

      const entry = this.storage.get(key)
      if (entry) {
        keys.push({
          name: key,
          expiration: entry.expiration,
          metadata: entry.metadata
        })
      }
      scannedCount++
    }

    // Determine if there are more results
    const lastScannedIndex = startIndex + scannedCount
    let hasMore = false

    if (lastScannedIndex < sortedKeys.length) {
      // Check if next key still matches prefix
      const nextKey = sortedKeys[lastScannedIndex]
      hasMore = !prefix || nextKey.startsWith(prefix)
    }

    // Generate cursor for next page
    let nextCursor: string | undefined
    if (hasMore && keys.length > 0) {
      // Use key-based cursor for better consistency
      nextCursor = `key:${keys[keys.length - 1].name}`
    }

    return {
      keys,
      list_complete: !hasMore,
      cursor: nextCursor
    }
  }

  /**
   * Get a value with its metadata
   */
  async getWithMetadata<Metadata = unknown>(
    key: string,
    options?: KVGetOptions
  ): Promise<{ value: string | unknown | null; metadata: Metadata | null }> {
    let entry: StorageEntry | undefined

    // Use DO storage if available, otherwise use in-memory storage
    if (this._state) {
      const stored = await this._state.storage.get<Uint8Array | ArrayBuffer | StorageEntry>(key)
      if (stored === undefined) {
        return { value: null, metadata: null }
      }

      // Handle different stored value types
      if (stored instanceof Uint8Array) {
        entry = { value: stored.buffer.slice(stored.byteOffset, stored.byteOffset + stored.byteLength) as ArrayBuffer }
      } else if (stored instanceof ArrayBuffer) {
        entry = { value: stored }
      } else if (typeof stored === 'object' && stored !== null && 'value' in stored) {
        // It's a StorageEntry with metadata/expiration
        entry = stored as StorageEntry
      } else {
        // Try to handle as raw value
        entry = { value: stored as ArrayBuffer }
      }

      // Check expiration for DO-stored entries
      // entry is guaranteed to be defined here due to the if-else chain above
      if (entry!.expiration !== undefined) {
        const nowSeconds = Math.floor(Date.now() / 1000)
        if (entry!.expiration <= nowSeconds) {
          await this._state.storage.delete(key)
          return { value: null, metadata: null }
        }
      }
    } else {
      this.cleanExpired(key)
      entry = this.storage.get(key)
    }

    if (!entry) {
      return { value: null, metadata: null }
    }

    const type = options?.type || 'text'
    let value: string | unknown | null = null

    switch (type) {
      case 'text': {
        const decoder = new TextDecoder()
        value = decoder.decode(entry.value)
        break
      }
      case 'json': {
        const decoder = new TextDecoder()
        const text = decoder.decode(entry.value)
        value = JSON.parse(text)
        break
      }
      case 'arrayBuffer': {
        value = entry.value.slice(0)
        break
      }
      case 'stream': {
        const buffer = entry.value.slice(0)
        value = new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(buffer))
            controller.close()
          }
        })
        break
      }
    }

    return {
      value,
      metadata: (entry.metadata as Metadata) || null
    }
  }
}
