/**
 * @openflare/utils - Shared utilities for OpenFlare packages
 *
 * This package provides common utilities used across OpenFlare packages,
 * including stream handling, caching, and search algorithms.
 *
 * @example Using StreamReader
 * ```typescript
 * import { StreamReader } from '@openflare/utils';
 *
 * // Convert various inputs to ArrayBuffer
 * const buffer = await StreamReader.toArrayBuffer(input);
 *
 * // Create a stream from ArrayBuffer
 * const stream = StreamReader.createStream(buffer);
 * ```
 *
 * @example Using LRU Cache
 * ```typescript
 * import { LRUCache } from '@openflare/utils';
 *
 * const cache = new LRUCache(1000);
 * cache.set('key', 'text', value, 300); // TTL in seconds
 * const cached = cache.get('key', 'text');
 * ```
 *
 * @example Using binary search
 * ```typescript
 * import { binarySearchPrefix, binarySearchGreater } from '@openflare/utils';
 *
 * const keys = ['a', 'ab', 'abc', 'b', 'bc'];
 * const startIndex = binarySearchPrefix(keys, 'ab');
 * ```
 *
 * @packageDocumentation
 */

// Stream utilities
export { StreamReader } from './stream-reader.js'

// LRU Cache
export { LRUCache, type LRUCacheEntry } from './lru-cache.js'

// Binary search utilities
export { binarySearchGreater, binarySearchPrefix } from './binary-search.js'
