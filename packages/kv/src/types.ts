// @openflare/kv - Type definitions

/**
 * Options for KV get operations
 */
export interface KVGetOptions {
  type?: 'text' | 'json' | 'arrayBuffer' | 'stream'
  cacheTtl?: number
}

/**
 * Options for KV put operations
 */
export interface KVPutOptions {
  expiration?: number
  expirationTtl?: number
  metadata?: Record<string, unknown>
}

/**
 * Options for KV list operations
 */
export interface KVListOptions {
  prefix?: string
  limit?: number
  cursor?: string
}

/**
 * Key info returned from list operations
 */
export interface KVKeyInfo {
  name: string
  expiration?: number
  metadata?: unknown
}

/**
 * Result of list operations
 */
export interface KVListResult {
  keys: KVKeyInfo[]
  list_complete: boolean
  cursor?: string
}

/**
 * Result of getWithMetadata operations
 */
export interface KVValueWithMetadata<Metadata = unknown> {
  value: string | null
  metadata: Metadata | null
}

/**
 * Internal storage entry
 */
export interface StorageEntry {
  value: ArrayBuffer
  expiration?: number
  metadata?: Record<string, unknown>
}

/**
 * DO Storage interface matching DurableObjectStorage
 */
export interface DOStorage {
  get<T>(key: string): Promise<T | undefined>
  get<T>(keys: string[]): Promise<Map<string, T>>
  put<T>(key: string, value: T): Promise<void>
  put<T>(entries: Map<string, T>): Promise<void>
  delete(key: string): Promise<boolean>
  delete(keys: string[]): Promise<number>
  list<T>(options?: { prefix?: string; limit?: number; start?: string; end?: string }): Promise<Map<string, T>>
}

/**
 * StatelessDOState interface matching @openflare/do
 */
export interface StatelessDOState {
  id: { toString(): string }
  storage: DOStorage
}

/**
 * Constructor options for KV
 */
export interface KVOptions {
  state?: StatelessDOState
  standalone?: boolean
  cacheSize?: number
}

/**
 * KVNamespace interface - Cloudflare Workers compatible
 */
export interface KVNamespace {
  get(key: string, options?: KVGetOptions): Promise<string | unknown | ArrayBuffer | ReadableStream | null>
  put(key: string, value: string | ArrayBuffer | ArrayBufferView | ReadableStream, options?: KVPutOptions): Promise<void>
  delete(key: string): Promise<void>
  list(options?: KVListOptions): Promise<KVListResult>
  getWithMetadata<Metadata = unknown>(key: string, options?: KVGetOptions): Promise<{ value: string | unknown | null; metadata: Metadata | null }>
}
