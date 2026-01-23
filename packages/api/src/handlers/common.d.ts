import type { Context } from 'hono';
import type { WorkerScript, DONamespace, ApiResponse } from '../types';
/**
 * Result of looking up a worker script
 */
export interface ScriptLookupResult {
    script: WorkerScript | null;
    errorResponse: Response | null;
}
/**
 * Looks up a worker script and returns an error response if not found
 *
 * @param c - Hono context
 * @param accountId - Account identifier
 * @param scriptName - Script name to look up
 * @returns Script if found, or error response
 *
 * @example
 * ```typescript
 * const { script, errorResponse } = lookupScript(c, accountId, scriptName);
 * if (errorResponse) return errorResponse;
 * // Use script...
 * ```
 */
export declare function lookupScript(c: Context, accountId: string, scriptName: string): ScriptLookupResult;
/**
 * Looks up a worker script and returns it, or throws a not found response
 *
 * @param c - Hono context
 * @param accountId - Account identifier
 * @param scriptName - Script name to look up
 * @returns Script if found, or the error response to return
 */
export declare function getScriptOrError(c: Context, accountId: string, scriptName: string): Promise<WorkerScript | Response>;
/**
 * Looks up a DO namespace and returns it, or returns an error response
 *
 * @param c - Hono context
 * @param accountId - Account identifier
 * @param namespaceId - Namespace identifier
 * @returns Namespace if found, or the error response to return
 */
export declare function getNamespaceOrError(c: Context, accountId: string, namespaceId: string): Promise<DONamespace | Response>;
/**
 * Checks if a value is a Response object
 */
export declare function isResponse(value: unknown): value is Response;
/**
 * Creates a success response with the script metadata
 *
 * @param script - The worker script
 * @returns API response with script metadata
 */
export declare function scriptMetadataResponse<T extends WorkerScript>(script: T): ApiResponse<{
    id: string;
    etag: string;
    handlers: string[];
    modified_on: string;
    created_on: string;
}>;
/**
 * Creates a success response for a deleted resource
 *
 * @param id - The ID of the deleted resource
 * @returns API response confirming deletion
 */
export declare function deletedResponse(id: string): ApiResponse<{
    id: string;
}>;
/**
 * Parses JSON body from request with error handling
 *
 * @param c - Hono context
 * @returns Parsed JSON body or error response
 */
export declare function parseJsonBody<T = unknown>(c: Context): Promise<T | Response>;
/**
 * Updates a script and saves it to the store
 *
 * @param accountId - Account identifier
 * @param script - Script to update
 * @param updates - Partial updates to apply
 */
/**
 * Updates a script and saves it to the store
 *
 * @param c - Hono context (for accessing stores)
 * @param accountId - Account identifier
 * @param script - Script to update
 * @param updates - Partial updates to apply
 */
export declare function updateAndSaveScript(c: Context, accountId: string, script: WorkerScript, updates: Partial<WorkerScript>): WorkerScript;
//# sourceMappingURL=common.d.ts.map