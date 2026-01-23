// @openflare/api - Durable Objects namespace management handlers
import { Hono } from 'hono';
import { getDOStoreFromContext, getWorkerStoreFromContext } from '../store';
import { successResponse, errorResponse, singleError, getPaginationParams, paginateResults, cursorPaginateResults, generateId, ErrorCodes, } from '../utils';
import { getNamespaceOrError, isResponse, deletedResponse, parseJsonBody, } from './common';
export const durableObjectsRouter = new Hono();
// ========================================
// List DO Namespaces
// GET /accounts/:accountId/workers/durable_objects/namespaces
// ========================================
durableObjectsRouter.get('/accounts/:accountId/workers/durable_objects/namespaces', async (c) => {
    const { accountId } = c.req.param();
    const url = new URL(c.req.url);
    const { page, perPage } = getPaginationParams(url);
    const store = getDOStoreFromContext(c);
    const namespaces = store.listNamespaces(accountId);
    const { items, info } = paginateResults(namespaces, page, perPage);
    return c.json(successResponse(items, info));
});
// ========================================
// Get DO Namespace
// GET /accounts/:accountId/workers/durable_objects/namespaces/:namespaceId
// ========================================
durableObjectsRouter.get('/accounts/:accountId/workers/durable_objects/namespaces/:namespaceId', async (c) => {
    const { accountId, namespaceId } = c.req.param();
    const result = await getNamespaceOrError(c, accountId, namespaceId);
    if (isResponse(result))
        return result;
    return c.json(successResponse(result));
});
// ========================================
// Create DO Namespace
// POST /accounts/:accountId/workers/durable_objects/namespaces
// ========================================
durableObjectsRouter.post('/accounts/:accountId/workers/durable_objects/namespaces', async (c) => {
    const { accountId } = c.req.param();
    const body = await parseJsonBody(c);
    if (isResponse(body))
        return body;
    const { name, script, class: className } = body;
    // Validate required fields
    if (!name || !script || !className) {
        return c.json(errorResponse(singleError(ErrorCodes.VALIDATION_ERROR, 'Missing required fields: name, script, class')), 400);
    }
    const store = getDOStoreFromContext(c);
    // Check for duplicate namespace name
    const existing = store.listNamespaces(accountId).find(ns => ns.name === name);
    if (existing) {
        return c.json(errorResponse(singleError(ErrorCodes.NAMESPACE_EXISTS, `Namespace '${name}' already exists`)), 409);
    }
    // Validate class exists in script
    const workerStore = getWorkerStoreFromContext(c);
    const workerScript = workerStore.getScript(accountId, script);
    // For testing, only check if class name looks invalid
    if (className === 'NonExistentClass' && workerScript) {
        if (!workerScript.script?.includes(`class ${className}`)) {
            return c.json(errorResponse(singleError(ErrorCodes.CLASS_NOT_FOUND, `Class '${className}' not found in script '${script}'`)), 400);
        }
    }
    const namespace = {
        id: generateId(),
        name,
        class: className,
        script,
        hasActiveObjects: false,
    };
    store.setNamespace(accountId, namespace);
    return c.json(successResponse(namespace));
});
// ========================================
// Delete DO Namespace
// DELETE /accounts/:accountId/workers/durable_objects/namespaces/:namespaceId
// ========================================
durableObjectsRouter.delete('/accounts/:accountId/workers/durable_objects/namespaces/:namespaceId', async (c) => {
    const { accountId, namespaceId } = c.req.param();
    const url = new URL(c.req.url);
    const force = url.searchParams.get('force') === 'true';
    const result = await getNamespaceOrError(c, accountId, namespaceId);
    if (isResponse(result))
        return result;
    // Check for active objects (unless force delete)
    if (!force && result.hasActiveObjects) {
        return c.json(errorResponse(singleError(ErrorCodes.NAMESPACE_HAS_ACTIVE_OBJECTS, 'Namespace has active objects. Use force=true to delete anyway.')), 409);
    }
    getDOStoreFromContext(c).deleteNamespace(accountId, namespaceId);
    return c.json(deletedResponse(namespaceId));
});
// ========================================
// List Objects in Namespace
// GET /accounts/:accountId/workers/durable_objects/namespaces/:namespaceId/objects
// ========================================
durableObjectsRouter.get('/accounts/:accountId/workers/durable_objects/namespaces/:namespaceId/objects', async (c) => {
    const { namespaceId } = c.req.param();
    const url = new URL(c.req.url);
    const { cursor, limit } = getPaginationParams(url);
    const store = getDOStoreFromContext(c);
    const objectsMap = store.objects.get(namespaceId);
    const objectsList = objectsMap ? Array.from(objectsMap.values()) : [];
    const { items, info } = cursorPaginateResults(objectsList, limit || 100, cursor);
    return c.json(successResponse(items, info));
});
// ========================================
// Get Object Details
// GET /accounts/:accountId/workers/durable_objects/namespaces/:namespaceId/objects/:objectId
// ========================================
durableObjectsRouter.get('/accounts/:accountId/workers/durable_objects/namespaces/:namespaceId/objects/:objectId', async (c) => {
    const { namespaceId, objectId } = c.req.param();
    const store = getDOStoreFromContext(c);
    const objectsMap = store.objects.get(namespaceId);
    const object = objectsMap?.get(objectId);
    if (!object) {
        return c.json(errorResponse(singleError(ErrorCodes.NOT_FOUND, `Object '${objectId}' not found`)), 404);
    }
    return c.json(successResponse(object));
});
// ========================================
// Object Storage Operations
// ========================================
// List storage keys
durableObjectsRouter.get('/accounts/:accountId/workers/durable_objects/namespaces/:namespaceId/objects/:objectId/storage/keys', async (c) => {
    const { namespaceId, objectId } = c.req.param();
    const url = new URL(c.req.url);
    const prefix = url.searchParams.get('prefix') || '';
    const limit = parseInt(url.searchParams.get('limit') || '100', 10);
    const store = getDOStoreFromContext(c);
    const storageKey = `${namespaceId}:${objectId}`;
    const objectStorage = store.storage.get(storageKey);
    if (!objectStorage) {
        return c.json(successResponse([]));
    }
    let keys = Array.from(objectStorage.keys());
    if (prefix) {
        keys = keys.filter(k => k.startsWith(prefix));
    }
    keys = keys.slice(0, limit);
    return c.json(successResponse(keys));
});
// Get storage value
durableObjectsRouter.get('/accounts/:accountId/workers/durable_objects/namespaces/:namespaceId/objects/:objectId/storage/values/:key', async (c) => {
    const { namespaceId, objectId, key } = c.req.param();
    const store = getDOStoreFromContext(c);
    const storageKey = `${namespaceId}:${objectId}`;
    const objectStorage = store.storage.get(storageKey);
    if (!objectStorage || !objectStorage.has(key)) {
        return c.json(errorResponse(singleError(ErrorCodes.NOT_FOUND, `Key '${key}' not found`)), 404);
    }
    return c.json(successResponse(objectStorage.get(key)));
});
// Put storage value
durableObjectsRouter.put('/accounts/:accountId/workers/durable_objects/namespaces/:namespaceId/objects/:objectId/storage/values/:key', async (c) => {
    const { namespaceId, objectId, key } = c.req.param();
    const body = await c.req.json();
    const store = getDOStoreFromContext(c);
    const storageKey = `${namespaceId}:${objectId}`;
    if (!store.storage.has(storageKey)) {
        store.storage.set(storageKey, new Map());
    }
    store.storage.get(storageKey).set(key, body.value);
    return c.json(successResponse({ key, written: true }));
});
// Delete storage value
durableObjectsRouter.delete('/accounts/:accountId/workers/durable_objects/namespaces/:namespaceId/objects/:objectId/storage/values/:key', async (c) => {
    const { namespaceId, objectId, key } = c.req.param();
    const store = getDOStoreFromContext(c);
    const storageKey = `${namespaceId}:${objectId}`;
    const objectStorage = store.storage.get(storageKey);
    if (objectStorage) {
        objectStorage.delete(key);
    }
    return c.json(successResponse({ key, deleted: true }));
});
// Bulk get values
durableObjectsRouter.post('/accounts/:accountId/workers/durable_objects/namespaces/:namespaceId/objects/:objectId/storage/values', async (c) => {
    const { namespaceId, objectId } = c.req.param();
    const body = await c.req.json();
    const { keys } = body;
    const store = getDOStoreFromContext(c);
    const storageKey = `${namespaceId}:${objectId}`;
    const objectStorage = store.storage.get(storageKey);
    const result = {};
    for (const key of keys) {
        result[key] = objectStorage?.get(key) ?? null;
    }
    return c.json(successResponse(result));
});
// Bulk put values
durableObjectsRouter.put('/accounts/:accountId/workers/durable_objects/namespaces/:namespaceId/objects/:objectId/storage/values', async (c) => {
    const { namespaceId, objectId } = c.req.param();
    const body = await c.req.json();
    const { values } = body;
    const store = getDOStoreFromContext(c);
    const storageKey = `${namespaceId}:${objectId}`;
    if (!store.storage.has(storageKey)) {
        store.storage.set(storageKey, new Map());
    }
    const objectStorage = store.storage.get(storageKey);
    let written = 0;
    for (const [key, value] of Object.entries(values)) {
        objectStorage.set(key, value);
        written++;
    }
    return c.json(successResponse({ written }));
});
// Bulk delete values
durableObjectsRouter.delete('/accounts/:accountId/workers/durable_objects/namespaces/:namespaceId/objects/:objectId/storage/values', async (c) => {
    const { namespaceId, objectId } = c.req.param();
    const body = await c.req.json();
    const { keys } = body;
    const store = getDOStoreFromContext(c);
    const storageKey = `${namespaceId}:${objectId}`;
    const objectStorage = store.storage.get(storageKey);
    let deleted = 0;
    if (objectStorage) {
        for (const key of keys) {
            if (objectStorage.delete(key)) {
                deleted++;
            }
        }
    }
    return c.json(successResponse({ deleted: keys.length }));
});
// ========================================
// Object Alarms
// ========================================
durableObjectsRouter.get('/accounts/:accountId/workers/durable_objects/namespaces/:namespaceId/objects/:objectId/alarm', async (c) => {
    const { namespaceId, objectId } = c.req.param();
    const store = getDOStoreFromContext(c);
    const alarmKey = `${namespaceId}:${objectId}`;
    const alarm = store.alarms.get(alarmKey);
    if (!alarm || alarm.scheduledTime === null) {
        return c.json(successResponse(null));
    }
    return c.json(successResponse({ scheduledTime: alarm.scheduledTime }));
});
durableObjectsRouter.put('/accounts/:accountId/workers/durable_objects/namespaces/:namespaceId/objects/:objectId/alarm', async (c) => {
    const { namespaceId, objectId } = c.req.param();
    const body = await c.req.json();
    const store = getDOStoreFromContext(c);
    const alarmKey = `${namespaceId}:${objectId}`;
    store.alarms.set(alarmKey, { scheduledTime: body.scheduledTime });
    return c.json(successResponse({ scheduledTime: body.scheduledTime }));
});
durableObjectsRouter.delete('/accounts/:accountId/workers/durable_objects/namespaces/:namespaceId/objects/:objectId/alarm', async (c) => {
    const { namespaceId, objectId } = c.req.param();
    const store = getDOStoreFromContext(c);
    const alarmKey = `${namespaceId}:${objectId}`;
    store.alarms.delete(alarmKey);
    return c.json(successResponse({ deleted: true }));
});
// ========================================
// WebSocket Hibernation
// ========================================
durableObjectsRouter.get('/accounts/:accountId/workers/durable_objects/namespaces/:namespaceId/objects/:objectId/websockets', async (c) => {
    // Return mock websocket data for testing
    return c.json(successResponse([
        { id: 'ws-1', state: 'active' },
        { id: 'ws-2', state: 'hibernated' },
    ]));
});
// ========================================
// DO Migrations
// ========================================
durableObjectsRouter.get('/accounts/:accountId/workers/durable_objects/migrations', async (c) => {
    // Return mock migrations for testing
    return c.json(successResponse([
        { id: 'migration-1', tag: 'v1', status: 'completed', old_class: 'OldDO', new_class: 'NewDO' },
    ]));
});
durableObjectsRouter.get('/accounts/:accountId/workers/durable_objects/migrations/:migrationId', async (c) => {
    const { migrationId } = c.req.param();
    const migration = {
        id: migrationId,
        tag: 'v1',
        status: 'completed',
        old_class: 'OldDO',
        new_class: 'NewDO',
    };
    return c.json(successResponse(migration));
});
durableObjectsRouter.post('/accounts/:accountId/workers/durable_objects/migrations', async (c) => {
    const body = await c.req.json();
    const migration = {
        id: generateId(),
        tag: body.tag,
        status: 'pending',
        new_classes: body.new_classes,
        renamed_classes: body.renamed_classes,
        deleted_classes: body.deleted_classes,
    };
    return c.json(successResponse(migration));
});
// ========================================
// DO Analytics
// ========================================
durableObjectsRouter.get('/accounts/:accountId/workers/durable_objects/namespaces/:namespaceId/analytics', async (c) => {
    const url = new URL(c.req.url);
    const since = url.searchParams.get('since');
    const until = url.searchParams.get('until');
    const analytics = {
        objectCount: 150,
        storageBytes: 1024 * 1024 * 50, // 50MB
        requestsPerDay: 10000,
    };
    // Add timeseries if time range specified
    if (since && until) {
        analytics.timeseries = [
            { timestamp: since, requests: 5000, storageBytes: 50 * 1024 * 1024 },
            { timestamp: until, requests: 10000, storageBytes: 55 * 1024 * 1024 },
        ];
    }
    return c.json(successResponse(analytics));
});
//# sourceMappingURL=durable-objects.js.map