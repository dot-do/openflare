// @openflare/api - Rate limiting middleware
import { errorResponse, singleError } from '../utils';
import { RATE_LIMIT_WINDOW_MS } from '../constants';
/** In-memory storage for rate limit state keyed by client identifier */
const rateLimitMap = new Map();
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
export function createRateLimiter(limit) {
    return async (c, next) => {
        const key = getClientKey(c);
        const now = Date.now();
        let state = rateLimitMap.get(key);
        if (!state || state.resetAt < now) {
            state = { requests: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };
            rateLimitMap.set(key, state);
        }
        state.requests++;
        const remaining = Math.max(0, limit - state.requests);
        setRateLimitHeaders(c, limit, remaining, state.resetAt);
        if (state.requests > limit) {
            return c.json(errorResponse(singleError(429, 'Rate limit exceeded')), 429);
        }
        await next();
        // Set headers again after next() in case response was created
        setRateLimitHeaders(c, limit, Math.max(0, limit - state.requests), state.resetAt);
        return;
    };
}
/**
 * Gets a unique identifier for the client from the request
 */
function getClientKey(c) {
    return c.req.header('Authorization') ||
        c.req.header('CF-Connecting-IP') ||
        'anonymous';
}
/**
 * Sets standard rate limit headers on the response
 */
function setRateLimitHeaders(c, limit, remaining, resetAt) {
    c.res.headers.set('X-RateLimit-Limit', String(limit));
    c.res.headers.set('X-RateLimit-Remaining', String(remaining));
    c.res.headers.set('X-RateLimit-Reset', String(Math.ceil(resetAt / 1000)));
}
/**
 * Clears the rate limit map (useful for testing)
 */
export function clearRateLimits() {
    rateLimitMap.clear();
}
//# sourceMappingURL=rate-limit.js.map