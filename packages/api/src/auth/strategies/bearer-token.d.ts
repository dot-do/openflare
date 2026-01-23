import type { Context } from 'hono';
import type { AuthStrategy, AuthResult } from '../types';
import type { ApiToken } from '../../types';
import { type VerifyTokenOptions } from '../token';
/**
 * Options for BearerTokenStrategy
 */
export interface BearerTokenStrategyOptions {
    /** Custom token verification function */
    verifyToken?: (token: string) => Promise<ApiToken | null>;
    /** Token validation options */
    validationOptions?: VerifyTokenOptions;
}
/**
 * Bearer token authentication strategy
 *
 * Authenticates requests using Bearer tokens in the Authorization header.
 * Compatible with Cloudflare API tokens.
 *
 * Features:
 * - Token format validation (length, character set)
 * - Expiration checks with clock skew tolerance
 * - Configurable validation options
 *
 * Rate Limiting Considerations:
 * -----------------------------
 * When implementing rate limiting for Bearer token authentication, consider:
 *
 * 1. Per-Token Rate Limits: Each token should have independent rate limit
 *    tracking. Default: 1200 requests/5 minutes per token (Cloudflare standard).
 *
 * 2. Token-Specific Limits: Tokens can be created with custom rate limits
 *    based on the associated permissions or subscription tier.
 *
 * 3. Burst Handling: Allow short bursts above the average rate to accommodate
 *    legitimate batch operations while maintaining overall limits.
 *
 * 4. Token Rotation Impact: When tokens are rolled/rotated, rate limit
 *    counters should transfer to the new token value to prevent abuse.
 *
 * 5. Failed Token Tracking: Track invalid token attempts per IP address
 *    to detect and block token enumeration attacks.
 *
 * 6. Response Headers: Include X-RateLimit-Limit, X-RateLimit-Remaining,
 *    and X-RateLimit-Reset headers in responses for client awareness.
 *
 * 7. Graceful Degradation: When approaching limits, return 429 with
 *    Retry-After header instead of immediate hard failures.
 *
 * @example
 * ```typescript
 * const strategy = new BearerTokenStrategy();
 * // Or with custom verification:
 * const strategy = new BearerTokenStrategy({
 *   verifyToken: async (token) => await myTokenVerifier(token)
 * });
 * // Or with validation options:
 * const strategy = new BearerTokenStrategy({
 *   validationOptions: {
 *     clockSkewToleranceMs: 10000,
 *     requireExpiration: true,
 *   }
 * });
 * ```
 */
export declare class BearerTokenStrategy implements AuthStrategy {
    readonly name = "bearer-token";
    private verifyToken?;
    private validationOptions;
    constructor(options?: BearerTokenStrategyOptions);
    /**
     * Checks if the request has a Bearer token in the Authorization header
     */
    canHandle(c: Context): boolean;
    /**
     * Authenticates the request using the Bearer token
     */
    authenticate(c: Context): Promise<AuthResult>;
    /**
     * Default token verification using the token store
     */
    private defaultVerifyToken;
}
//# sourceMappingURL=bearer-token.d.ts.map