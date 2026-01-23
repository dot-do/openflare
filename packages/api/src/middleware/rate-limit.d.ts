import type { MiddlewareHandler } from 'hono';
/**
 * Creates a rate limiting middleware handler
 *
 * @param limit - Maximum number of requests allowed per window
 * @returns Hono middleware handler that enforces rate limits
 *
 * @example
 * ```typescript
 * const app = new Hono();
 * app.use('/api/*', createRateLimiter(1000));
 * ```
 */
export declare function createRateLimiter(limit: number): MiddlewareHandler;
/**
 * Clears the rate limit map (useful for testing)
 */
export declare function clearRateLimits(): void;
//# sourceMappingURL=rate-limit.d.ts.map