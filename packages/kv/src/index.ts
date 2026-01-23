/**
 * @openflare/kv - Portable KV Namespace implementation.
 *
 * Provides a fully Cloudflare-compatible KV interface that can run on any platform.
 *
 * @example Basic usage with standalone mode
 * ```typescript
 * import { createKV } from '@openflare/kv';
 *
 * // Create a KV instance for testing
 * const kv = createKV({ standalone: true });
 *
 * // Store and retrieve data
 * await kv.put('user:123', JSON.stringify({ name: 'Alice', age: 30 }));
 * const data = await kv.get('user:123', { type: 'json' });
 * console.log(data); // { name: 'Alice', age: 30 }
 * ```
 *
 * @example Using with Durable Objects for persistence
 * ```typescript
 * import { createKV } from '@openflare/kv';
 * import { StatelessDOState } from '@openflare/do';
 *
 * // In your Durable Object class
 * class MyDurableObject {
 *   kv: KV;
 *
 *   constructor(state: DurableObjectState) {
 *     this.kv = createKV({ state });
 *   }
 *
 *   async fetch(request: Request) {
 *     await this.kv.put('counter', '0');
 *     const count = await this.kv.get('counter');
 *     return new Response(count);
 *   }
 * }
 * ```
 *
 * @example Working with metadata and expiration
 * ```typescript
 * import { createKV } from '@openflare/kv';
 *
 * const kv = createKV({ standalone: true });
 *
 * // Store with metadata and TTL (expires in 1 hour)
 * await kv.put('session:abc123', 'user-data', {
 *   expirationTtl: 3600,
 *   metadata: { userId: '123', createdAt: Date.now() }
 * });
 *
 * // Retrieve with metadata
 * const result = await kv.getWithMetadata('session:abc123');
 * console.log(result.value); // 'user-data'
 * console.log(result.metadata); // { userId: '123', createdAt: ... }
 * ```
 *
 * @example Listing keys with pagination
 * ```typescript
 * import { createKV } from '@openflare/kv';
 *
 * const kv = createKV({ standalone: true });
 *
 * // Store multiple keys
 * await kv.put('app:setting:theme', 'dark');
 * await kv.put('app:setting:language', 'en');
 * await kv.put('app:data:cache', '...');
 *
 * // List all keys with prefix
 * const result = await kv.list({ prefix: 'app:setting:', limit: 10 });
 * for (const key of result.keys) {
 *   console.log(key.name); // 'app:setting:theme', 'app:setting:language'
 * }
 *
 * // Paginate through results
 * let cursor = result.cursor;
 * while (cursor) {
 *   const nextPage = await kv.list({ prefix: 'app:setting:', cursor });
 *   // Process nextPage.keys
 *   cursor = nextPage.cursor;
 * }
 * ```
 *
 * @packageDocumentation
 */

// Re-export types
export type {
  KVGetOptions,
  KVPutOptions,
  KVListOptions,
  KVKeyInfo,
  KVListResult,
  KVValueWithMetadata,
  KVOptions,
  KVNamespace,
  DOStorage,
  StatelessDOState
} from './types.js'

// Re-export utilities from shared package
export { LRUCache } from '@openflare/utils'

// Re-export main class
export { KV } from './kv.js'

// Factory function
import { KV } from './kv.js'
import type { KVOptions } from './types.js'

/**
 * Create a new KV namespace instance
 * @param options.state - StatelessDOState from @openflare/do for DO-backed storage
 * @param options.standalone - Enable standalone mode with in-memory storage (for testing)
 * @param options.cacheSize - Maximum number of entries in the LRU cache (default: 1000)
 *
 * @example
 * ```typescript
 * // Standalone mode for testing
 * const kv = createKV({ standalone: true });
 *
 * // With DO state for production
 * const kvWithState = createKV({ state: durableObjectState });
 * ```
 */
export function createKV(options?: KVOptions): KV {
  return new KV(options)
}

export default KV
