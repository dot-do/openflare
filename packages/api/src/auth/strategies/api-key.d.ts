import type { Context } from 'hono';
import type { AuthStrategy, AuthResult } from '../types';
/**
 * API Key authentication strategy
 *
 * Authenticates requests using X-Auth-Email and X-Auth-Key headers.
 * This is the legacy Cloudflare authentication method.
 *
 * Rate Limiting Considerations:
 * -----------------------------
 * When implementing rate limiting for API key authentication, consider:
 *
 * 1. Per-Key Rate Limits: Track request counts per API key to prevent abuse
 *    from a single key. Typical limits: 1200 requests/5 minutes (Cloudflare standard).
 *
 * 2. Per-IP Rate Limits: Implement IP-based limits as a fallback for failed
 *    authentication attempts to prevent brute force attacks.
 *
 * 3. Sliding Window: Use sliding window algorithms rather than fixed windows
 *    to prevent burst abuse at window boundaries.
 *
 * 4. Graduated Response: Start with warnings (429 + Retry-After header) before
 *    implementing hard blocks or temporary bans.
 *
 * 5. Failed Auth Tracking: Track failed authentication attempts separately
 *    with stricter limits (e.g., 5 failures/minute triggers temporary lockout).
 *
 * 6. Key-Specific Overrides: Allow certain API keys to have custom rate limits
 *    for high-volume legitimate use cases.
 *
 * @example
 * ```typescript
 * const strategy = new ApiKeyStrategy();
 * ```
 */
export declare class ApiKeyStrategy implements AuthStrategy {
    readonly name = "api-key";
    /**
     * Checks if the request has both X-Auth-Email and X-Auth-Key headers
     */
    canHandle(c: Context): boolean;
    /**
     * Authenticates the request using the API key
     */
    authenticate(c: Context): Promise<AuthResult>;
}
/**
 * Checks for partial API key authentication (missing one header)
 *
 * @param c - Hono request context
 * @returns Error result if partial auth detected, null otherwise
 */
export declare function checkPartialApiKeyAuth(c: Context): AuthResult | null;
//# sourceMappingURL=api-key.d.ts.map