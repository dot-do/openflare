// @openflare/api - Utility functions
import { MAX_SCRIPT_SIZE, PAGINATION } from './constants';
// ========================================
// Response Helpers
// ========================================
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
export function successResponse(result, resultInfo) {
    const response = {
        success: true,
        errors: [],
        messages: [],
        result,
    };
    if (resultInfo) {
        response.result_info = resultInfo;
    }
    return response;
}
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
export function errorResponse(errors, status = 400) {
    return {
        success: false,
        errors,
        messages: [],
        result: null,
    };
}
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
export function singleError(code, message) {
    return [{ code, message }];
}
// ========================================
// Pagination Helpers
// ========================================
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
export function getPaginationParams(url) {
    const page = parseInt(url.searchParams.get('page') || String(PAGINATION.DEFAULT_PAGE), 10);
    const perPage = parseInt(url.searchParams.get('per_page') || String(PAGINATION.DEFAULT_PER_PAGE), 10);
    const cursor = url.searchParams.get('cursor') || undefined;
    const limit = url.searchParams.get('limit')
        ? parseInt(url.searchParams.get('limit'), 10)
        : undefined;
    return { page, perPage, cursor, limit };
}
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
export function paginateResults(items, page, perPage) {
    const totalCount = items.length;
    const totalPages = Math.ceil(totalCount / perPage);
    const startIndex = (page - 1) * perPage;
    const paginatedItems = items.slice(startIndex, startIndex + perPage);
    return {
        items: paginatedItems,
        info: {
            page,
            per_page: perPage,
            total_count: totalCount,
            total_pages: totalPages,
        },
    };
}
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
export function cursorPaginateResults(items, limit = PAGINATION.DEFAULT_LIMIT, cursor) {
    // Cursor is an offset encoded as base64
    let startIndex = 0;
    if (cursor) {
        try {
            startIndex = parseInt(Buffer.from(cursor, 'base64').toString(), 10);
        }
        catch {
            startIndex = 0;
        }
    }
    const paginatedItems = items.slice(startIndex, startIndex + limit);
    const nextCursor = startIndex + limit < items.length
        ? Buffer.from(String(startIndex + limit)).toString('base64')
        : '';
    return {
        items: paginatedItems,
        info: {
            page: 1,
            per_page: limit,
            total_count: items.length,
            total_pages: 1,
            cursor: nextCursor,
        },
    };
}
// ========================================
// ID Generation
// ========================================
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
export function generateId() {
    return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
}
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
export function generateEtag() {
    return `etag-${generateId()}`;
}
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
export function generateRequestId() {
    return `${generateId()}-${Date.now().toString(36)}`;
}
// ========================================
// Script Validation
// ========================================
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
export function validateScript(script) {
    try {
        // For ES modules, we can't use Function constructor directly
        // Instead, do basic syntax checks
        let braceCount = 0;
        let parenCount = 0;
        let bracketCount = 0;
        let inString = null;
        let escaped = false;
        for (let i = 0; i < script.length; i++) {
            const char = script[i];
            if (escaped) {
                escaped = false;
                continue;
            }
            if (char === '\\') {
                escaped = true;
                continue;
            }
            if (inString) {
                if (char === inString) {
                    inString = null;
                }
                continue;
            }
            if (char === '"' || char === "'" || char === '`') {
                inString = char;
                continue;
            }
            switch (char) {
                case '{':
                    braceCount++;
                    break;
                case '}':
                    braceCount--;
                    break;
                case '(':
                    parenCount++;
                    break;
                case ')':
                    parenCount--;
                    break;
                case '[':
                    bracketCount++;
                    break;
                case ']':
                    bracketCount--;
                    break;
            }
            if (braceCount < 0 || parenCount < 0 || bracketCount < 0) {
                return { valid: false, error: 'Mismatched brackets or parentheses' };
            }
        }
        if (braceCount !== 0 || parenCount !== 0 || bracketCount !== 0) {
            return { valid: false, error: 'Unclosed brackets or parentheses' };
        }
        if (inString) {
            return { valid: false, error: 'Unclosed string literal' };
        }
        return { valid: true };
    }
    catch (e) {
        return { valid: false, error: e.message };
    }
}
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
export function extractHandlers(script) {
    const handlers = [];
    if (/async\s+fetch\s*\(|fetch\s*:\s*async|fetch\s*\(/.test(script)) {
        handlers.push('fetch');
    }
    if (/scheduled\s*\(|scheduled\s*:/.test(script)) {
        handlers.push('scheduled');
    }
    if (/queue\s*\(|queue\s*:/.test(script)) {
        handlers.push('queue');
    }
    if (/email\s*\(|email\s*:/.test(script)) {
        handlers.push('email');
    }
    return handlers.length > 0 ? handlers : ['fetch'];
}
// ========================================
// Size Validation
// ========================================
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
export function validateScriptSize(content) {
    const size = typeof content === 'string' ? new Blob([content]).size : content.byteLength;
    return size <= MAX_SCRIPT_SIZE;
}
// ========================================
// Permission Helpers
// ========================================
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
export function hasPermission(userPermissions, requiredResource, requiredAction) {
    for (const perm of userPermissions) {
        // Wildcard permission
        if (perm === '*:*')
            return true;
        const [resource, action] = perm.split(':');
        // Check if resource matches
        const resourceMatch = resource === '*' || resource === requiredResource;
        // Check if action matches
        const actionMatch = action === '*' || action === requiredAction;
        if (resourceMatch && actionMatch)
            return true;
    }
    return false;
}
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
export function getRequiredPermission(method, path) {
    // Parse the path to determine resource type
    let resource = 'unknown';
    if (path.includes('/workers/scripts')) {
        resource = 'workers';
    }
    else if (path.includes('/workers/durable_objects') || path.includes('/durable_objects')) {
        resource = 'durable_objects';
    }
    else if (path.includes('/accounts')) {
        resource = 'accounts';
    }
    // Determine action based on HTTP method
    let action = 'read';
    switch (method) {
        case 'GET':
        case 'HEAD':
            action = 'read';
            break;
        case 'POST':
        case 'PUT':
        case 'PATCH':
            action = 'write';
            break;
        case 'DELETE':
            action = 'delete';
            break;
    }
    return { resource, action };
}
// ========================================
// Error Codes (Cloudflare-compatible)
// ========================================
/**
 * Standard error codes compatible with Cloudflare API
 */
export const ErrorCodes = {
    // Authentication errors (10000-10009)
    /** Generic authentication error */
    AUTHENTICATION_ERROR: 10000,
    /** Token is invalid or malformed */
    INVALID_TOKEN: 10001,
    /** Token has expired */
    TOKEN_EXPIRED: 10002,
    /** API key is invalid */
    INVALID_API_KEY: 10003,
    /** User lacks required permissions */
    INSUFFICIENT_PERMISSIONS: 10004,
    /** Account not authorized for this token */
    ACCOUNT_NOT_AUTHORIZED: 10005,
    // Worker errors (10007-10030)
    /** Worker script not found */
    SCRIPT_NOT_FOUND: 10007,
    /** Worker script has syntax errors */
    SCRIPT_PARSE_ERROR: 10021,
    /** Worker script exceeds size limit */
    SCRIPT_SIZE_EXCEEDED: 10027,
    // Durable Object errors (10060-10070)
    /** Namespace already exists with this name */
    NAMESPACE_EXISTS: 10060,
    /** Class not found in the worker script */
    CLASS_NOT_FOUND: 10061,
    /** Namespace not found */
    NAMESPACE_NOT_FOUND: 10062,
    /** Cannot delete namespace with active objects */
    NAMESPACE_HAS_ACTIVE_OBJECTS: 10063,
    // General errors
    /** Invalid JSON in request body */
    INVALID_JSON: 6003,
    /** Request validation failed */
    VALIDATION_ERROR: 6003,
    /** Internal server error */
    INTERNAL_ERROR: 10000,
    /** Resource not found */
    NOT_FOUND: 404,
};
//# sourceMappingURL=utils.js.map