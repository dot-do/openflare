// @openflare/api - Rate limiting middleware

import type { MiddlewareHandler } from 'hono';
import { errorResponse, singleError } from '../utils';
import { RATE_LIMIT_WINDOW_MS } from '../constants';

/**
 * Rate limit state for tracking request counts
 */
interface RateLimitState {
  /** Number of requests made in current window */
  requests: number;
  /** Timestamp when the rate limit window resets */
  resetAt: number;
}

/** In-memory storage for rate limit state keyed by client identifier */
const rateLimitMap = new Map<string, RateLimitState>();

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
export function createRateLimiter(limit: number): MiddlewareHandler {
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
      return c.json(
        errorResponse(singleError(429, 'Rate limit exceeded')),
        429
      );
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
function getClientKey(c: Parameters<MiddlewareHandler>[0]): string {
  return c.req.header('Authorization') ||
         c.req.header('CF-Connecting-IP') ||
         'anonymous';
}

/**
 * Sets standard rate limit headers on the response
 */
function setRateLimitHeaders(
  c: Parameters<MiddlewareHandler>[0],
  limit: number,
  remaining: number,
  resetAt: number
): void {
  c.res.headers.set('X-RateLimit-Limit', String(limit));
  c.res.headers.set('X-RateLimit-Remaining', String(remaining));
  c.res.headers.set('X-RateLimit-Reset', String(Math.ceil(resetAt / 1000)));
}

/**
 * Clears the rate limit map (useful for testing)
 */
export function clearRateLimits(): void {
  rateLimitMap.clear();
}
