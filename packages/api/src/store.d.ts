import type { WorkerStore, DOStore, TokenStore, WorkerScript, DONamespace, ApiToken } from './types';
export interface CacheConfig {
    /** Time-to-live in milliseconds. Default: 60000 (1 minute) */
    ttlMs?: number;
    /** Maximum number of entries in the cache. Default: 1000 */
    maxEntries?: number;
    /** Enable cache statistics tracking. Default: false */
    enableStats?: boolean;
}
export interface CacheStats {
    hits: number;
    misses: number;
    evictions: number;
    invalidations: number;
    size: number;
}
export declare class StoreCache<T> {
    private cache;
    private ttlMs;
    private maxEntries;
    private enableStats;
    private stats;
    constructor(config?: CacheConfig);
    /**
     * Get a value from cache if it exists and hasn't expired.
     */
    get(key: string): T | undefined;
    /**
     * Set a value in the cache with optional custom TTL.
     */
    set(key: string, value: T, customTtlMs?: number): void;
    /**
     * Invalidate (delete) a specific cache entry.
     */
    invalidate(key: string): boolean;
    /**
     * Invalidate all entries matching a prefix.
     */
    invalidateByPrefix(prefix: string): number;
    /**
     * Clear all cache entries.
     */
    clear(): void;
    /**
     * Get cache statistics.
     */
    getStats(): CacheStats;
    /**
     * Reset cache statistics.
     */
    resetStats(): void;
    /**
     * Clean up expired entries.
     */
    cleanup(): number;
    private updateSize;
}
export interface TokenExpirationResult {
    valid: boolean;
    isExpired: boolean;
    error?: string;
    expiresOn?: string;
}
export interface ValidateTokenExpirationOptions {
    requireExpiration?: boolean;
}
/**
 * Validates token expiration status.
 * Returns detailed information about the token's expiration state.
 */
export declare function validateTokenExpiration(token: ApiToken, options?: ValidateTokenExpirationOptions): TokenExpirationResult;
export interface CachedWorkerStore extends WorkerStore {
    cache: StoreCache<WorkerScript>;
    getCacheStats(): CacheStats;
}
export declare function createWorkerStore(cacheConfig?: CacheConfig): CachedWorkerStore;
export interface CachedDOStore extends DOStore {
    cache: StoreCache<DONamespace>;
    getCacheStats(): CacheStats;
}
export declare function createDOStore(cacheConfig?: CacheConfig): CachedDOStore;
export interface CachedTokenStore extends TokenStore {
    cache: StoreCache<ApiToken>;
    getCacheStats(): CacheStats;
    /** Get token by value without expiration validation (for introspection) */
    getTokenRaw(tokenValue: string): ApiToken | undefined;
}
export declare function createTokenStore(cacheConfig?: CacheConfig): CachedTokenStore;
export declare function getWorkerStore(): WorkerStore;
export declare function getDOStore(): DOStore;
export declare function getTokenStore(): TokenStore;
export declare function resetStores(): void;
import type { Context } from 'hono';
/**
 * Gets the WorkerStore from the Hono context.
 * Falls back to the global singleton if context stores are not set.
 */
export declare function getWorkerStoreFromContext(c: Context): WorkerStore;
/**
 * Gets the DOStore from the Hono context.
 * Falls back to the global singleton if context stores are not set.
 */
export declare function getDOStoreFromContext(c: Context): DOStore;
/**
 * Gets the TokenStore from the Hono context.
 * Falls back to the global singleton if context stores are not set.
 */
export declare function getTokenStoreFromContext(c: Context): TokenStore;
//# sourceMappingURL=store.d.ts.map