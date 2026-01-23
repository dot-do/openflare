import type { MiddlewareHandler } from 'hono';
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
export declare function createContentTypeValidator(basePath: string): MiddlewareHandler;
/**
 * Creates middleware that validates JSON body syntax
 *
 * @returns Hono middleware handler
 */
export declare function createJsonBodyValidator(): MiddlewareHandler;
/**
 * Creates middleware that validates path parameters
 *
 * @returns Hono middleware handler
 */
export declare function createPathValidator(): MiddlewareHandler;
//# sourceMappingURL=validation.d.ts.map