// @openflare/api - Request validation middleware
import { errorResponse, singleError, ErrorCodes } from '../utils';
import { BODY_METHODS, VALID_CONTENT_TYPES } from '../constants';
/**
 * Creates middleware that validates Content-Type for requests with body
 *
 * @param basePath - The API base path to apply validation to
 * @returns Hono middleware handler
 *
 * @example
 * ```typescript
 * app.use('*', createContentTypeValidator('/client/v4'));
 * ```
 */
export function createContentTypeValidator(basePath) {
    return async (c, next) => {
        const method = c.req.method;
        const path = new URL(c.req.url).pathname;
        // Only validate for API routes
        if (!path.startsWith(basePath)) {
            await next();
            return;
        }
        if (isBodyMethod(method)) {
            const contentType = c.req.header('Content-Type') || '';
            // Skip Content-Type check for specific routes that don't require it
            if (shouldSkipContentTypeCheck(path, method)) {
                await next();
                return;
            }
            if (!isValidContentType(contentType)) {
                return c.json(errorResponse(singleError(415, 'Unsupported Media Type: Content-Type header required')), 415);
            }
        }
        await next();
        return;
    };
}
/**
 * Creates middleware that validates JSON body syntax
 *
 * @returns Hono middleware handler
 */
export function createJsonBodyValidator() {
    return async (c, next) => {
        const method = c.req.method;
        const contentType = c.req.header('Content-Type') || '';
        if (isBodyMethod(method) && contentType.includes('application/json')) {
            try {
                const text = await c.req.text();
                if (text) {
                    JSON.parse(text);
                }
            }
            catch (e) {
                return c.json(errorResponse(singleError(ErrorCodes.INVALID_JSON, 'Invalid JSON body')), 400);
            }
        }
        await next();
        return;
    };
}
/**
 * Creates middleware that validates path parameters
 *
 * @returns Hono middleware handler
 */
export function createPathValidator() {
    return async (c, next) => {
        const path = new URL(c.req.url).pathname;
        // Check for empty path parameters (e.g., /accounts//workers)
        if (path.includes('//')) {
            return c.json(errorResponse(singleError(400, 'Invalid path: empty parameter')), 400);
        }
        await next();
        return;
    };
}
/**
 * Checks if the HTTP method requires a body
 */
function isBodyMethod(method) {
    return BODY_METHODS.includes(method);
}
/**
 * Checks if the content type is valid for API requests
 */
function isValidContentType(contentType) {
    return VALID_CONTENT_TYPES.some(valid => contentType.includes(valid));
}
/**
 * Determines if Content-Type validation should be skipped for this route
 */
function shouldSkipContentTypeCheck(path, method) {
    // Worker script uploads use multipart/form-data
    if (path.includes('/workers/scripts/') && method === 'PUT') {
        return true;
    }
    // Tail sessions and token roll operations may have no body
    if (path.includes('/tails') || path.includes('/roll')) {
        return true;
    }
    return false;
}
//# sourceMappingURL=validation.js.map