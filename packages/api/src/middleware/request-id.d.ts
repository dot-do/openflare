import type { MiddlewareHandler } from 'hono';
/**
 * Creates middleware that assigns a unique request ID to each request
 *
 * The request ID is:
 * - Stored in the apiContext for use by handlers
 * - Added to the response as the CF-Ray header (Cloudflare-compatible)
 *
 * @returns Hono middleware handler
 *
 * @example
 * ```typescript
 * app.use('*', createRequestIdMiddleware());
 * ```
 */
export declare function createRequestIdMiddleware(): MiddlewareHandler;
//# sourceMappingURL=request-id.d.ts.map