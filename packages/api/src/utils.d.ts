import type { ApiResponse, ApiError, PaginationInfo } from './types';
/**
 * Creates a successful API response
 *
 * @param result - The response data
 * @param resultInfo - Optional pagination information
 * @returns Cloudflare-compatible API response object
 *
 * @example
 * ```typescript
 * return c.json(successResponse({ id: '123', name: 'Test' }));
 * ```
 */
export declare function successResponse<T>(result: T, resultInfo?: PaginationInfo): ApiResponse<T>;
/**
 * Creates an error API response
 *
 * @param errors - Array of API errors
 * @param status - HTTP status code (unused, kept for compatibility)
 * @returns Cloudflare-compatible error response object
 *
 * @example
 * ```typescript
 * return c.json(errorResponse(singleError(404, 'Not found')), 404);
 * ```
 */
export declare function errorResponse(errors: ApiError[], status?: number): ApiResponse<null>;
/**
 * Creates a single-error array for use with errorResponse
 *
 * @param code - Error code (numeric)
 * @param message - Human-readable error message
 * @returns Array containing single ApiError
 *
 * @example
 * ```typescript
 * const errors = singleError(ErrorCodes.NOT_FOUND, 'Resource not found');
 * ```
 */
export declare function singleError(code: number, message: string): ApiError[];
/**
 * Extracts pagination parameters from a URL
 *
 * @param url - The request URL
 * @returns Object with page, perPage, cursor, and limit values
 *
 * @example
 * ```typescript
 * const { page, perPage, cursor } = getPaginationParams(new URL(c.req.url));
 * ```
 */
export declare function getPaginationParams(url: URL): {
    page: number;
    perPage: number;
    cursor?: string;
    limit?: number;
};
/**
 * Paginates an array of results using page-based pagination
 *
 * @param items - Full array of items to paginate
 * @param page - Page number (1-indexed)
 * @param perPage - Number of items per page
 * @returns Object with paginated items and pagination info
 *
 * @example
 * ```typescript
 * const { items, info } = paginateResults(allScripts, 1, 20);
 * return c.json(successResponse(items, info));
 * ```
 */
export declare function paginateResults<T>(items: T[], page: number, perPage: number): {
    items: T[];
    info: PaginationInfo;
};
/**
 * Paginates an array of results using cursor-based pagination
 *
 * @param items - Full array of items to paginate
 * @param limit - Maximum number of items to return
 * @param cursor - Optional cursor from previous response
 * @returns Object with paginated items and pagination info including next cursor
 *
 * @example
 * ```typescript
 * const { items, info } = cursorPaginateResults(allObjects, 100, cursor);
 * return c.json(successResponse(items, info));
 * ```
 */
export declare function cursorPaginateResults<T>(items: T[], limit?: number, cursor?: string): {
    items: T[];
    info: PaginationInfo;
};
/**
 * Generates a random alphanumeric ID
 *
 * @returns Random string suitable for use as an identifier
 *
 * @example
 * ```typescript
 * const id = generateId(); // e.g., "3kj2h4g5l7m8n9"
 * ```
 */
export declare function generateId(): string;
/**
 * Generates an ETag for resource versioning
 *
 * @returns ETag string prefixed with "etag-"
 *
 * @example
 * ```typescript
 * const etag = generateEtag(); // e.g., "etag-3kj2h4g5l7m8n9"
 * ```
 */
export declare function generateEtag(): string;
/**
 * Generates a request ID with timestamp component
 *
 * @returns Request ID string with timestamp suffix
 *
 * @example
 * ```typescript
 * const requestId = generateRequestId(); // e.g., "3kj2h4g5l7m8n9-lk4j3h2"
 * ```
 */
export declare function generateRequestId(): string;
/**
 * Validates JavaScript/TypeScript script syntax
 *
 * Performs basic syntax validation including:
 * - Matching braces, parentheses, and brackets
 * - Properly closed string literals
 *
 * @param script - The script content to validate
 * @returns Object with valid boolean and optional error message
 *
 * @example
 * ```typescript
 * const { valid, error } = validateScript(scriptContent);
 * if (!valid) {
 *   return c.json(errorResponse(singleError(10021, error)), 400);
 * }
 * ```
 */
export declare function validateScript(script: string): {
    valid: boolean;
    error?: string;
};
/**
 * Extracts handler names from a Worker script
 *
 * Detects common Cloudflare Worker handlers:
 * - fetch: HTTP request handler
 * - scheduled: Cron trigger handler
 * - queue: Queue consumer handler
 * - email: Email handler
 *
 * @param script - The script content to analyze
 * @returns Array of handler names found in the script
 *
 * @example
 * ```typescript
 * const handlers = extractHandlers(script); // ['fetch', 'scheduled']
 * ```
 */
export declare function extractHandlers(script: string): string[];
/**
 * Validates that script content is within the maximum allowed size
 *
 * @param content - Script content as string or ArrayBuffer
 * @returns True if within size limit, false otherwise
 *
 * @example
 * ```typescript
 * if (!validateScriptSize(scriptContent)) {
 *   return c.json(errorResponse(singleError(10027, 'Script too large')), 400);
 * }
 * ```
 */
export declare function validateScriptSize(content: string | ArrayBuffer): boolean;
/**
 * Checks if a user has the required permission
 *
 * Permission format: "resource:action" (e.g., "workers:read", "durable_objects:write")
 * Supports wildcards: "*:*" (all), "workers:*" (all worker actions)
 *
 * @param userPermissions - Array of permission strings the user has
 * @param requiredResource - The resource being accessed
 * @param requiredAction - The action being performed
 * @returns True if user has permission, false otherwise
 *
 * @example
 * ```typescript
 * if (!hasPermission(user.permissions, 'workers', 'write')) {
 *   return c.json(errorResponse(singleError(10004, 'Insufficient permissions')), 403);
 * }
 * ```
 */
export declare function hasPermission(userPermissions: string[], requiredResource: string, requiredAction: string): boolean;
/**
 * Determines the required permission for an HTTP request
 *
 * @param method - HTTP method
 * @param path - Request path
 * @returns Object with resource and action strings
 *
 * @example
 * ```typescript
 * const { resource, action } = getRequiredPermission('POST', '/client/v4/accounts/123/workers/scripts');
 * // { resource: 'workers', action: 'write' }
 * ```
 */
export declare function getRequiredPermission(method: string, path: string): {
    resource: string;
    action: string;
};
/**
 * Standard error codes compatible with Cloudflare API
 */
export declare const ErrorCodes: {
    /** Generic authentication error */
    readonly AUTHENTICATION_ERROR: 10000;
    /** Token is invalid or malformed */
    readonly INVALID_TOKEN: 10001;
    /** Token has expired */
    readonly TOKEN_EXPIRED: 10002;
    /** API key is invalid */
    readonly INVALID_API_KEY: 10003;
    /** User lacks required permissions */
    readonly INSUFFICIENT_PERMISSIONS: 10004;
    /** Account not authorized for this token */
    readonly ACCOUNT_NOT_AUTHORIZED: 10005;
    /** Worker script not found */
    readonly SCRIPT_NOT_FOUND: 10007;
    /** Worker script has syntax errors */
    readonly SCRIPT_PARSE_ERROR: 10021;
    /** Worker script exceeds size limit */
    readonly SCRIPT_SIZE_EXCEEDED: 10027;
    /** Namespace already exists with this name */
    readonly NAMESPACE_EXISTS: 10060;
    /** Class not found in the worker script */
    readonly CLASS_NOT_FOUND: 10061;
    /** Namespace not found */
    readonly NAMESPACE_NOT_FOUND: 10062;
    /** Cannot delete namespace with active objects */
    readonly NAMESPACE_HAS_ACTIVE_OBJECTS: 10063;
    /** Invalid JSON in request body */
    readonly INVALID_JSON: 6003;
    /** Request validation failed */
    readonly VALIDATION_ERROR: 6003;
    /** Internal server error */
    readonly INTERNAL_ERROR: 10000;
    /** Resource not found */
    readonly NOT_FOUND: 404;
};
//# sourceMappingURL=utils.d.ts.map