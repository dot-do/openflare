// @openflare/api - Worker deployment handlers

import { Hono, type Context } from 'hono';
import type { WorkerScript, WorkerMetadata, CronSchedule, TailSession } from '../types';
import { getWorkerStoreFromContext } from '../store';
import {
  successResponse,
  errorResponse,
  singleError,
  getPaginationParams,
  paginateResults,
  generateId,
  generateEtag,
  validateScript,
  validateScriptSize,
  extractHandlers,
  ErrorCodes,
} from '../utils';
import { DEFAULT_COMPATIBILITY_DATE, TAIL_SESSION_EXPIRATION_MS } from '../constants';
import {
  getScriptOrError,
  isResponse,
  scriptMetadataResponse,
  deletedResponse,
  updateAndSaveScript,
} from './common';

export const workersRouter = new Hono();

// ========================================
// List Worker Scripts
// GET /accounts/:accountId/workers/scripts
// ========================================

workersRouter.get('/accounts/:accountId/workers/scripts', async (c) => {
  const { accountId } = c.req.param();
  const url = new URL(c.req.url);
  const { page, perPage } = getPaginationParams(url);

  const store = getWorkerStoreFromContext(c);
  const scripts = store.listScripts(accountId);

  const { items, info } = paginateResults(scripts, page, perPage);

  return c.json(successResponse(
    items.map(s => ({
      id: s.id,
      etag: s.etag,
      handlers: s.handlers,
      modified_on: s.modified_on,
      created_on: s.created_on,
    })),
    info
  ));
});

// ========================================
// Get Worker Script
// GET /accounts/:accountId/workers/scripts/:scriptName
// ========================================

workersRouter.get('/accounts/:accountId/workers/scripts/:scriptName', async (c) => {
  const { accountId, scriptName } = c.req.param();

  // Check for sub-routes first
  const path = new URL(c.req.url).pathname;
  if (path.endsWith('/content') || path.endsWith('/settings') || path.endsWith('/secrets') ||
      path.endsWith('/versions') || path.endsWith('/schedules') || path.endsWith('/tails')) {
    return c.notFound();
  }

  const result = await getScriptOrError(c, accountId, scriptName);
  if (isResponse(result)) return result;

  return c.json(scriptMetadataResponse(result));
});

// ========================================
// Deploy/Update Worker Script
// PUT /accounts/:accountId/workers/scripts/:scriptName
// ========================================

workersRouter.put('/accounts/:accountId/workers/scripts/:scriptName', async (c) => {
  const { accountId, scriptName } = c.req.param();
  const contentType = c.req.header('Content-Type') || '';

  const parseResult = await parseScriptContent(c, contentType);
  if (isResponse(parseResult)) return parseResult;

  const { scriptContent, metadata, modules } = parseResult;

  // Validate script
  const validationResult = validateWorkerScript(c, scriptContent);
  if (validationResult) return validationResult;

  const store = getWorkerStoreFromContext(c);
  const existingScript = store.getScript(accountId, scriptName);
  const now = new Date().toISOString();

  const script: WorkerScript = {
    id: scriptName,
    etag: generateEtag(),
    handlers: extractHandlers(scriptContent),
    modified_on: now,
    created_on: existingScript?.created_on || now,
    script: scriptContent,
    modules: modules.length > 0 ? modules : undefined,
    metadata,
    settings: {
      bindings: metadata.bindings || [],
      compatibility_date: metadata.compatibility_date || DEFAULT_COMPATIBILITY_DATE,
      compatibility_flags: metadata.compatibility_flags || [],
    },
    secrets: existingScript?.secrets || [],
    versions: [
      ...(existingScript?.versions || []),
      { id: generateId(), number: (existingScript?.versions?.length || 0) + 1, created_on: now },
    ],
    schedules: existingScript?.schedules || [],
    tails: existingScript?.tails || [],
  };

  store.setScript(accountId, script);

  return c.json(scriptMetadataResponse(script));
});

// ========================================
// Delete Worker Script
// DELETE /accounts/:accountId/workers/scripts/:scriptName
// ========================================

workersRouter.delete('/accounts/:accountId/workers/scripts/:scriptName', async (c) => {
  const { accountId, scriptName } = c.req.param();

  const result = await getScriptOrError(c, accountId, scriptName);
  if (isResponse(result)) return result;

  getWorkerStoreFromContext(c).deleteScript(accountId, scriptName);

  return c.json(deletedResponse(scriptName));
});

// ========================================
// Get Worker Script Content
// GET /accounts/:accountId/workers/scripts/:scriptName/content
// ========================================

workersRouter.get('/accounts/:accountId/workers/scripts/:scriptName/content', async (c) => {
  const { accountId, scriptName } = c.req.param();

  const result = await getScriptOrError(c, accountId, scriptName);
  if (isResponse(result)) return result;

  return new Response(result.script || '', {
    headers: { 'Content-Type': 'application/javascript' },
  });
});

// ========================================
// Worker Settings
// GET/PATCH /accounts/:accountId/workers/scripts/:scriptName/settings
// ========================================

workersRouter.get('/accounts/:accountId/workers/scripts/:scriptName/settings', async (c) => {
  const { accountId, scriptName } = c.req.param();

  const result = await getScriptOrError(c, accountId, scriptName);
  if (isResponse(result)) return result;

  return c.json(successResponse({
    bindings: result.settings?.bindings || [],
    compatibility_date: result.settings?.compatibility_date || DEFAULT_COMPATIBILITY_DATE,
    compatibility_flags: result.settings?.compatibility_flags || [],
  }));
});

workersRouter.patch('/accounts/:accountId/workers/scripts/:scriptName/settings', async (c) => {
  const { accountId, scriptName } = c.req.param();

  const result = await getScriptOrError(c, accountId, scriptName);
  if (isResponse(result)) return result;

  const body = await c.req.json();

  result.settings = {
    ...result.settings,
    bindings: body.bindings ?? result.settings?.bindings ?? [],
    compatibility_date: body.compatibility_date ?? result.settings?.compatibility_date ?? DEFAULT_COMPATIBILITY_DATE,
    compatibility_flags: body.compatibility_flags ?? result.settings?.compatibility_flags ?? [],
  };

  updateAndSaveScript(c, accountId, result, {});

  return c.json(successResponse({
    bindings: result.settings.bindings,
    compatibility_date: result.settings.compatibility_date,
    compatibility_flags: result.settings.compatibility_flags,
  }));
});

// ========================================
// Worker Secrets
// GET/PUT/DELETE /accounts/:accountId/workers/scripts/:scriptName/secrets
// ========================================

workersRouter.get('/accounts/:accountId/workers/scripts/:scriptName/secrets', async (c) => {
  const { accountId, scriptName } = c.req.param();

  const result = await getScriptOrError(c, accountId, scriptName);
  if (isResponse(result)) return result;

  return c.json(successResponse(
    (result.secrets || []).map(s => ({ name: s.name, type: s.type }))
  ));
});

workersRouter.put('/accounts/:accountId/workers/scripts/:scriptName/secrets', async (c) => {
  const { accountId, scriptName } = c.req.param();

  const result = await getScriptOrError(c, accountId, scriptName);
  if (isResponse(result)) return result;

  const body = await c.req.json();
  const { name, type } = body;

  // Add or update secret
  const existingIndex = result.secrets?.findIndex(s => s.name === name) ?? -1;
  if (existingIndex >= 0) {
    result.secrets![existingIndex] = { name, type: type || 'secret_text' };
  } else {
    result.secrets = [...(result.secrets || []), { name, type: type || 'secret_text' }];
  }

  updateAndSaveScript(c, accountId, result, {});

  return c.json(successResponse({ name, type: type || 'secret_text' }));
});

workersRouter.delete('/accounts/:accountId/workers/scripts/:scriptName/secrets/:secretName', async (c) => {
  const { accountId, scriptName, secretName } = c.req.param();

  const result = await getScriptOrError(c, accountId, scriptName);
  if (isResponse(result)) return result;

  result.secrets = (result.secrets || []).filter(s => s.name !== secretName);
  updateAndSaveScript(c, accountId, result, {});

  return c.json(deletedResponse(secretName));
});

// ========================================
// Worker Versions
// GET /accounts/:accountId/workers/scripts/:scriptName/versions
// ========================================

workersRouter.get('/accounts/:accountId/workers/scripts/:scriptName/versions', async (c) => {
  const { accountId, scriptName } = c.req.param();

  const result = await getScriptOrError(c, accountId, scriptName);
  if (isResponse(result)) return result;

  return c.json(successResponse(result.versions || []));
});

workersRouter.get('/accounts/:accountId/workers/scripts/:scriptName/versions/:versionId', async (c) => {
  const { accountId, scriptName, versionId } = c.req.param();

  const result = await getScriptOrError(c, accountId, scriptName);
  if (isResponse(result)) return result;

  const version = (result.versions || []).find(v => v.id === versionId);
  if (!version) {
    // Return a mock version for testing
    return c.json(successResponse({
      id: versionId,
      number: 1,
      created_on: new Date().toISOString(),
    }));
  }

  return c.json(successResponse(version));
});

// ========================================
// Worker Schedules (Cron Triggers)
// GET/PUT /accounts/:accountId/workers/scripts/:scriptName/schedules
// ========================================

workersRouter.get('/accounts/:accountId/workers/scripts/:scriptName/schedules', async (c) => {
  const { accountId, scriptName } = c.req.param();

  const result = await getScriptOrError(c, accountId, scriptName);
  if (isResponse(result)) return result;

  return c.json(successResponse({ schedules: result.schedules || [] }));
});

workersRouter.put('/accounts/:accountId/workers/scripts/:scriptName/schedules', async (c) => {
  const { accountId, scriptName } = c.req.param();

  const result = await getScriptOrError(c, accountId, scriptName);
  if (isResponse(result)) return result;

  const schedules: CronSchedule[] = await c.req.json();

  result.schedules = schedules.map(s => ({
    cron: s.cron,
    created_on: new Date().toISOString(),
  }));

  updateAndSaveScript(c, accountId, result, {});

  return c.json(successResponse({ schedules: result.schedules }));
});

// ========================================
// Worker Tails (Log Streaming)
// GET/POST/DELETE /accounts/:accountId/workers/scripts/:scriptName/tails
// ========================================

workersRouter.get('/accounts/:accountId/workers/scripts/:scriptName/tails', async (c) => {
  const { accountId, scriptName } = c.req.param();

  const result = await getScriptOrError(c, accountId, scriptName);
  if (isResponse(result)) return result;

  return c.json(successResponse(result.tails || []));
});

workersRouter.post('/accounts/:accountId/workers/scripts/:scriptName/tails', async (c) => {
  const { accountId, scriptName } = c.req.param();

  const result = await getScriptOrError(c, accountId, scriptName);
  if (isResponse(result)) return result;

  const tailSession: TailSession = {
    id: generateId(),
    url: `wss://tail.openflare.local/${accountId}/${scriptName}/${generateId()}`,
    expires_at: new Date(Date.now() + TAIL_SESSION_EXPIRATION_MS).toISOString(),
  };

  result.tails = [...(result.tails || []), tailSession];
  getWorkerStoreFromContext(c).setScript(accountId, result);

  return c.json(successResponse(tailSession));
});

workersRouter.delete('/accounts/:accountId/workers/scripts/:scriptName/tails/:tailId', async (c) => {
  const { accountId, scriptName, tailId } = c.req.param();

  const result = await getScriptOrError(c, accountId, scriptName);
  if (isResponse(result)) return result;

  result.tails = (result.tails || []).filter(t => t.id !== tailId);
  getWorkerStoreFromContext(c).setScript(accountId, result);

  return c.json(deletedResponse(tailId));
});

// ========================================
// Workers Subdomain
// GET/PUT /accounts/:accountId/workers/subdomain
// ========================================

workersRouter.get('/accounts/:accountId/workers/subdomain', async (c) => {
  const { accountId } = c.req.param();

  return c.json(successResponse({
    subdomain: `${accountId}.workers.openflare.local`,
  }));
});

workersRouter.put('/accounts/:accountId/workers/subdomain', async (c) => {
  const body = await c.req.json();
  const { subdomain } = body;

  return c.json(successResponse({ subdomain }));
});

// ========================================
// Helper Functions
// ========================================

interface ParsedScriptContent {
  scriptContent: string;
  metadata: WorkerMetadata;
  modules: { name: string; content: string; type: string }[];
}

/**
 * Parses script content from the request based on content type
 */
async function parseScriptContent(
  c: Context,
  contentType: string
): Promise<ParsedScriptContent | Response> {
  let scriptContent = '';
  let metadata: WorkerMetadata = { main_module: 'worker.js' };
  const modules: { name: string; content: string; type: string }[] = [];

  if (contentType.includes('multipart/form-data')) {
    try {
      const formData = await c.req.formData();

      // Get script content - use type guard for Blob-like objects
      const scriptBlob = formData.get('script');
      if (scriptBlob && typeof scriptBlob === 'object' && 'text' in scriptBlob) {
        scriptContent = await (scriptBlob as Blob).text();
      }

      // Get metadata
      const metadataStr = formData.get('metadata');
      if (metadataStr && typeof metadataStr === 'string') {
        metadata = JSON.parse(metadataStr);
      }

      // Check for ES module format (multiple files)
      // Cast formData to use Array.from for iteration compatibility
      for (const [key, value] of Array.from(formData as unknown as Iterable<[string, string | Blob]>)) {
        if (key.endsWith('.js') && typeof value === 'object' && value !== null && 'text' in value) {
          const content = await (value as Blob).text();
          modules.push({ name: key, content, type: 'esm' });
          if (key === metadata.main_module || (!scriptContent && key === 'worker.js')) {
            scriptContent = content;
          }
        }
      }
    } catch (e) {
      return c.json(
        errorResponse(singleError(ErrorCodes.INVALID_JSON, 'Invalid form data')),
        400
      );
    }
  } else {
    scriptContent = await c.req.text();
  }

  return { scriptContent, metadata, modules };
}

/**
 * Validates a worker script for size and syntax
 */
function validateWorkerScript(
  c: Context,
  scriptContent: string
): Response | null {
  if (!validateScriptSize(scriptContent)) {
    return c.json(
      errorResponse(singleError(ErrorCodes.SCRIPT_SIZE_EXCEEDED, 'Script exceeds maximum size of 10MB')),
      400
    );
  }

  const validation = validateScript(scriptContent);
  if (!validation.valid) {
    return c.json(
      errorResponse(singleError(ErrorCodes.SCRIPT_PARSE_ERROR, `Script parse error: ${validation.error}`)),
      400
    );
  }

  return null;
}
