// @openflare/api - Request ID middleware
import { generateRequestId } from '../utils';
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
export function createRequestIdMiddleware() {
    return async (c, next) => {
        const requestId = generateRequestId();
        c.set('apiContext', { requestId });
        c.res.headers.set('CF-Ray', requestId);
        await next();
    };
}
//# sourceMappingURL=request-id.js.map