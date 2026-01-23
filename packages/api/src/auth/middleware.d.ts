import type { MiddlewareHandler } from 'hono';
import type { AuthMiddlewareOptions } from './types';
/**
 * Creates an authentication middleware handler
 *
 * The middleware supports multiple authentication strategies and can be
 * extended with custom strategies.
 *
 * Rate Limiting Integration Points:
 * ---------------------------------
 * The middleware provides hooks where rate limiting should be integrated:
 *
 * 1. onBeforeAuth: Check IP-based rate limits before processing authentication
 *    to prevent brute force attacks before any expensive operations.
 *
 * 2. onAfterAuth: Update per-token/per-key rate limit counters after successful
 *    authentication. This is the primary enforcement point.
 *
 * 3. onAuthFailure: Track failed authentication attempts per IP address.
 *    Implement exponential backoff for repeated failures.
 *
 * Rate Limit Response Format:
 * - Status: 429 Too Many Requests
 * - Headers:
 *   - Retry-After: seconds until rate limit resets
 *   - X-RateLimit-Limit: total requests allowed per window
 *   - X-RateLimit-Remaining: requests remaining in current window
 *   - X-RateLimit-Reset: Unix timestamp when the window resets
 *
 * @param options - Middleware configuration options
 * @returns Hono middleware handler
 *
 * @example
 * ```typescript
 * // Basic usage with default strategies
 * const authMiddleware = createAuthMiddleware({
 *   publicPaths: ['/health', '/version']
 * });
 *
 * // With custom strategies
 * const authMiddleware = createAuthMiddleware({
 *   strategies: [
 *     new JwtStrategy(),
 *     new BearerTokenStrategy(),
 *     new ApiKeyStrategy()
 *   ]
 * });
 *
 * // With hooks
 * const authMiddleware = createAuthMiddleware({
 *   onAfterAuth: (c, user) => {
 *     console.log(`User ${user.id} authenticated`);
 *   }
 * });
 * ```
 */
export declare function createAuthMiddleware(options?: AuthMiddlewareOptions): MiddlewareHandler;
//# sourceMappingURL=middleware.d.ts.map