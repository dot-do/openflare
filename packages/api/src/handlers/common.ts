// @openflare/api - Common handler utilities

import type { Context } from 'hono';
import type { WorkerScript, DONamespace, ApiResponse } from '../types';
import { getWorkerStoreFromContext, getDOStoreFromContext, getTokenStoreFromContext } from '../store';
import {
  successResponse,
  errorResponse,
  singleError,
  ErrorCodes,
} from '../utils';

// ========================================
// Script Lookup Utilities
// ========================================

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
export function lookupScript(
  c: Context,
  accountId: string,
  scriptName: string
): ScriptLookupResult {
  const store = getWorkerStoreFromContext(c);
  const script = store.getScript(accountId, scriptName);

  if (!script) {
    return {
      script: null,
      errorResponse: c.json(
        errorResponse(singleError(ErrorCodes.SCRIPT_NOT_FOUND, `Script '${scriptName}' not found`)),
        404
      ) as unknown as Response,
    };
  }

  return { script, errorResponse: null };
}

/**
 * Looks up a worker script and returns it, or throws a not found response
 *
 * @param c - Hono context
 * @param accountId - Account identifier
 * @param scriptName - Script name to look up
 * @returns Script if found, or the error response to return
 */
export async function getScriptOrError(
  c: Context,
  accountId: string,
  scriptName: string
): Promise<WorkerScript | Response> {
  const store = getWorkerStoreFromContext(c);
  const script = store.getScript(accountId, scriptName);

  if (!script) {
    return c.json(
      errorResponse(singleError(ErrorCodes.SCRIPT_NOT_FOUND, `Script '${scriptName}' not found`)),
      404
    );
  }

  return script;
}

// ========================================
// Namespace Lookup Utilities
// ========================================

/**
 * Looks up a DO namespace and returns it, or returns an error response
 *
 * @param c - Hono context
 * @param accountId - Account identifier
 * @param namespaceId - Namespace identifier
 * @returns Namespace if found, or the error response to return
 */
export async function getNamespaceOrError(
  c: Context,
  accountId: string,
  namespaceId: string
): Promise<DONamespace | Response> {
  const store = getDOStoreFromContext(c);
  const namespace = store.getNamespace(accountId, namespaceId);

  if (!namespace) {
    return c.json(
      errorResponse(singleError(ErrorCodes.NAMESPACE_NOT_FOUND, `Namespace '${namespaceId}' not found`)),
      404
    );
  }

  return namespace;
}

// ========================================
// Response Helpers
// ========================================

/**
 * Checks if a value is a Response object
 */
export function isResponse(value: unknown): value is Response {
  return value instanceof Response;
}

/**
 * Creates a success response with the script metadata
 *
 * @param script - The worker script
 * @returns API response with script metadata
 */
export function scriptMetadataResponse<T extends WorkerScript>(script: T) {
  return successResponse({
    id: script.id,
    etag: script.etag,
    handlers: script.handlers,
    modified_on: script.modified_on,
    created_on: script.created_on,
  });
}

/**
 * Creates a success response for a deleted resource
 *
 * @param id - The ID of the deleted resource
 * @returns API response confirming deletion
 */
export function deletedResponse(id: string): ApiResponse<{ id: string }> {
  return successResponse({ id });
}

// ========================================
// JSON Body Parsing
// ========================================

/**
 * Parses JSON body from request with error handling
 *
 * @param c - Hono context
 * @returns Parsed JSON body or error response
 */
export async function parseJsonBody<T = unknown>(
  c: Context
): Promise<T | Response> {
  try {
    return await c.req.json() as T;
  } catch {
    return c.json(
      errorResponse(singleError(ErrorCodes.INVALID_JSON, 'Invalid JSON body')),
      400
    );
  }
}

// ========================================
// Script Update Helpers
// ========================================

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
export function updateAndSaveScript(
  c: Context,
  accountId: string,
  script: WorkerScript,
  updates: Partial<WorkerScript>
): WorkerScript {
  Object.assign(script, updates, { modified_on: new Date().toISOString() });
  getWorkerStoreFromContext(c).setScript(accountId, script);
  return script;
}
