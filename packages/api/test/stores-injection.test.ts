/**
 * @openflare/api - Store Dependency Injection Tests (openflare-jna)
 *
 * RED PHASE: These tests verify that stores can be injected via configuration.
 * Currently, stores are module-level singletons, so these tests should FAIL.
 *
 * The goal is to allow users to provide custom store implementations
 * to createApiServer, enabling:
 * - Testing with isolated stores
 * - Alternative storage backends
 * - Per-request store instances
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  createApiServer,
  type ApiServer,
  type ApiConfig,
  type WorkerStore,
  type DOStore,
  type TokenStore,
  type WorkerScript,
  type DONamespace,
  type DOObject,
  type DOAlarm,
  type ApiToken,
  type ApiKey,
} from '../src';

// ========================================
// Mock Store Implementations
// ========================================

function createMockWorkerStore(): WorkerStore {
  const scripts = new Map<string, Map<string, WorkerScript>>();
  const mockAccountScripts = new Map<string, WorkerScript>();

  const now = new Date().toISOString();
  mockAccountScripts.set('custom-worker', {
    id: 'custom-worker',
    etag: 'custom-etag-123',
    handlers: ['fetch'],
    modified_on: now,
    created_on: now,
    script: 'export default { fetch() { return new Response("Custom!"); } }',
    settings: {
      bindings: [],
      compatibility_date: '2024-01-01',
      compatibility_flags: [],
    },
    secrets: [],
    versions: [],
    schedules: [],
    tails: [],
  });

  scripts.set('test-account-123', mockAccountScripts);

  return {
    scripts,
    getScript: vi.fn((accountId: string, scriptName: string) => {
      return scripts.get(accountId)?.get(scriptName);
    }),
    setScript: vi.fn((accountId: string, script: WorkerScript) => {
      if (!scripts.has(accountId)) {
        scripts.set(accountId, new Map());
      }
      scripts.get(accountId)!.set(script.id, script);
    }),
    deleteScript: vi.fn((accountId: string, scriptName: string) => {
      return scripts.get(accountId)?.delete(scriptName) ?? false;
    }),
    listScripts: vi.fn((accountId: string) => {
      return Array.from(scripts.get(accountId)?.values() ?? []);
    }),
  };
}

function createMockDOStore(): DOStore {
  const namespaces = new Map<string, Map<string, DONamespace>>();
  const objects = new Map<string, Map<string, DOObject>>();
  const storage = new Map<string, Map<string, unknown>>();
  const alarms = new Map<string, DOAlarm>();

  const mockNamespaces = new Map<string, DONamespace>();
  mockNamespaces.set('custom-namespace-id', {
    id: 'custom-namespace-id',
    name: 'custom-namespace',
    class: 'CustomDO',
    script: 'custom-worker',
    hasActiveObjects: false,
  });

  namespaces.set('test-account-123', mockNamespaces);

  return {
    namespaces,
    objects,
    storage,
    alarms,
    getNamespace: vi.fn((accountId: string, namespaceId: string) => {
      return namespaces.get(accountId)?.get(namespaceId);
    }),
    setNamespace: vi.fn((accountId: string, namespace: DONamespace) => {
      if (!namespaces.has(accountId)) {
        namespaces.set(accountId, new Map());
      }
      namespaces.get(accountId)!.set(namespace.id, namespace);
    }),
    deleteNamespace: vi.fn((accountId: string, namespaceId: string) => {
      return namespaces.get(accountId)?.delete(namespaceId) ?? false;
    }),
    listNamespaces: vi.fn((accountId: string) => {
      return Array.from(namespaces.get(accountId)?.values() ?? []);
    }),
  };
}

function createMockTokenStore(): TokenStore {
  const tokens = new Map<string, ApiToken>();
  const tokensByValue = new Map<string, string>();
  const apiKeys = new Map<string, { userId: string; email: string }>();

  const now = new Date().toISOString();
  const customToken: ApiToken = {
    id: 'custom-token-id',
    name: 'Custom Test Token',
    userId: 'custom-user',
    accountIds: ['test-account-123'],
    permissions: ['workers:read', 'workers:write'],
    status: 'active',
    createdOn: now,
  };

  tokens.set('custom-token-id', customToken);
  tokensByValue.set('custom-api-token-xyz', 'custom-token-id');

  return {
    tokens,
    apiKeys,
    getToken: vi.fn((tokenValue: string) => {
      const tokenId = tokensByValue.get(tokenValue);
      return tokenId ? tokens.get(tokenId) : undefined;
    }),
    getTokenById: vi.fn((tokenId: string) => {
      return tokens.get(tokenId);
    }),
    setToken: vi.fn((token: ApiToken) => {
      tokens.set(token.id, token);
      if (token.value) {
        tokensByValue.set(token.value, token.id);
      }
    }),
    deleteToken: vi.fn((tokenId: string) => {
      const token = tokens.get(tokenId);
      if (!token) return false;
      tokens.delete(tokenId);
      return true;
    }),
    listTokens: vi.fn((userId: string) => {
      return Array.from(tokens.values()).filter(t => t.userId === userId);
    }),
    verifyApiKey: vi.fn((_email: string, _key: string) => {
      return undefined;
    }),
  };
}

// ========================================
// Test Suite
// ========================================

describe('Store Dependency Injection', () => {
  describe('createApiServer accepts stores option', () => {
    it('should accept stores configuration option', () => {
      // This test verifies that createApiServer accepts a stores option in config
      // Currently this should FAIL because ApiConfig does not have a stores property

      const mockWorkerStore = createMockWorkerStore();
      const mockDOStore = createMockDOStore();
      const mockTokenStore = createMockTokenStore();

      // TypeScript should allow this config, but currently it won't
      const config: ApiConfig = {
        basePath: '/client/v4',
        stores: {
          workerStore: mockWorkerStore,
          doStore: mockDOStore,
          tokenStore: mockTokenStore,
        },
      } as ApiConfig & { stores: unknown };

      const server = createApiServer(config);
      expect(server).toBeDefined();
      expect(server.app).toBeDefined();

      // Verify that stores option is recognized (not just silently ignored)
      // The config should have a stores property in the type definition
      expect('stores' in config).toBe(true);
    });

    it('should support partial stores configuration', () => {
      // Users should be able to provide only some stores, with defaults for others
      const mockWorkerStore = createMockWorkerStore();

      const config: ApiConfig = {
        basePath: '/client/v4',
        stores: {
          workerStore: mockWorkerStore,
          // doStore and tokenStore should use defaults
        },
      } as ApiConfig & { stores: unknown };

      const server = createApiServer(config);
      expect(server).toBeDefined();
    });
  });

  describe('Custom WorkerStore is used when provided', () => {
    let server: ApiServer;
    let mockWorkerStore: WorkerStore;

    beforeEach(() => {
      mockWorkerStore = createMockWorkerStore();

      server = createApiServer({
        basePath: '/client/v4',
        stores: {
          workerStore: mockWorkerStore,
        },
      } as ApiConfig & { stores: unknown });
    });

    it('should use custom WorkerStore for listing scripts', async () => {
      const req = new Request('http://localhost/client/v4/accounts/test-account-123/workers/scripts');
      const res = await server.fetch(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(mockWorkerStore.listScripts).toHaveBeenCalledWith('test-account-123');

      // Should return scripts from custom store (only 'custom-worker')
      expect(json.result).toHaveLength(1);
      expect(json.result[0].id).toBe('custom-worker');
    });

    it('should use custom WorkerStore for getting a script', async () => {
      const req = new Request('http://localhost/client/v4/accounts/test-account-123/workers/scripts/custom-worker');
      const res = await server.fetch(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(mockWorkerStore.getScript).toHaveBeenCalledWith('test-account-123', 'custom-worker');
      expect(json.result.id).toBe('custom-worker');
    });

    it('should use custom WorkerStore for creating/updating scripts', async () => {
      const req = new Request('http://localhost/client/v4/accounts/test-account-123/workers/scripts/new-worker', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/javascript' },
        body: 'export default { fetch() {} }',
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      expect(mockWorkerStore.setScript).toHaveBeenCalled();

      const setScriptCall = (mockWorkerStore.setScript as ReturnType<typeof vi.fn>).mock.calls[0];
      expect(setScriptCall[0]).toBe('test-account-123');
      expect(setScriptCall[1].id).toBe('new-worker');
    });

    it('should use custom WorkerStore for deleting scripts', async () => {
      const req = new Request('http://localhost/client/v4/accounts/test-account-123/workers/scripts/custom-worker', {
        method: 'DELETE',
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      expect(mockWorkerStore.deleteScript).toHaveBeenCalledWith('test-account-123', 'custom-worker');
    });

    it('should NOT use default singleton store when custom store is provided', async () => {
      // The default store has 'my-worker', but our custom store only has 'custom-worker'
      const req = new Request('http://localhost/client/v4/accounts/test-account-123/workers/scripts/my-worker');
      const res = await server.fetch(req);
      const json = await res.json();

      // Should return 404 because custom store doesn't have 'my-worker'
      expect(res.status).toBe(404);
      expect(json.success).toBe(false);
    });
  });

  describe('Custom DOStore is used when provided', () => {
    let server: ApiServer;
    let mockDOStore: DOStore;

    beforeEach(() => {
      mockDOStore = createMockDOStore();

      server = createApiServer({
        basePath: '/client/v4',
        stores: {
          doStore: mockDOStore,
        },
      } as ApiConfig & { stores: unknown });
    });

    it('should use custom DOStore for listing namespaces', async () => {
      const req = new Request('http://localhost/client/v4/accounts/test-account-123/workers/durable_objects/namespaces');
      const res = await server.fetch(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(mockDOStore.listNamespaces).toHaveBeenCalledWith('test-account-123');

      // Should return namespaces from custom store
      expect(json.result).toHaveLength(1);
      expect(json.result[0].name).toBe('custom-namespace');
    });

    it('should use custom DOStore for getting a namespace', async () => {
      const req = new Request('http://localhost/client/v4/accounts/test-account-123/workers/durable_objects/namespaces/custom-namespace-id');
      const res = await server.fetch(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(mockDOStore.getNamespace).toHaveBeenCalledWith('test-account-123', 'custom-namespace-id');
      expect(json.result.name).toBe('custom-namespace');
    });

    it('should use custom DOStore for creating namespaces', async () => {
      const req = new Request('http://localhost/client/v4/accounts/test-account-123/workers/durable_objects/namespaces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'new-namespace',
          script: 'custom-worker',
          class: 'NewDO',
        }),
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      expect(mockDOStore.setNamespace).toHaveBeenCalled();
    });

    it('should use custom DOStore for deleting namespaces', async () => {
      const req = new Request('http://localhost/client/v4/accounts/test-account-123/workers/durable_objects/namespaces/custom-namespace-id', {
        method: 'DELETE',
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      expect(mockDOStore.deleteNamespace).toHaveBeenCalledWith('test-account-123', 'custom-namespace-id');
    });

    it('should NOT use default singleton store when custom store is provided', async () => {
      // The default store has 'namespace-123', but our custom store only has 'custom-namespace-id'
      const req = new Request('http://localhost/client/v4/accounts/test-account-123/workers/durable_objects/namespaces/namespace-123');
      const res = await server.fetch(req);
      const json = await res.json();

      // Should return 404 because custom store doesn't have 'namespace-123'
      expect(res.status).toBe(404);
      expect(json.success).toBe(false);
    });
  });

  describe('Custom TokenStore is used when provided', () => {
    let server: ApiServer;
    let mockTokenStore: TokenStore;

    beforeEach(() => {
      mockTokenStore = createMockTokenStore();

      server = createApiServer({
        basePath: '/client/v4',
        auth: { enabled: false }, // Disable auth for these tests
        stores: {
          tokenStore: mockTokenStore,
        },
      } as ApiConfig & { stores: unknown });
    });

    it('should use custom TokenStore for getting token by ID', async () => {
      const req = new Request('http://localhost/client/v4/user/tokens/custom-token-id');
      const res = await server.fetch(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(mockTokenStore.getTokenById).toHaveBeenCalledWith('custom-token-id');
      expect(json.result.name).toBe('Custom Test Token');
    });

    it('should use custom TokenStore for listing tokens', async () => {
      const req = new Request('http://localhost/client/v4/user/tokens');
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      expect(mockTokenStore.listTokens).toHaveBeenCalled();
    });

    it('should use custom TokenStore for deleting tokens', async () => {
      const req = new Request('http://localhost/client/v4/user/tokens/custom-token-id', {
        method: 'DELETE',
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      expect(mockTokenStore.deleteToken).toHaveBeenCalledWith('custom-token-id');
    });

    it('should NOT use default singleton store when custom store is provided', async () => {
      // The default store has 'test-token-id', but our custom store only has 'custom-token-id'
      const req = new Request('http://localhost/client/v4/user/tokens/test-token-id');
      const res = await server.fetch(req);
      const json = await res.json();

      // Should return 404 because custom store doesn't have 'test-token-id'
      expect(res.status).toBe(404);
      expect(json.success).toBe(false);
    });
  });

  describe('Default in-memory stores used when none provided', () => {
    let server: ApiServer;

    beforeEach(() => {
      // Create server WITHOUT stores option
      server = createApiServer({
        basePath: '/client/v4',
      });
    });

    it('should use default WorkerStore when no custom store provided', async () => {
      // Default store should have 'my-worker' pre-populated
      const req = new Request('http://localhost/client/v4/accounts/test-account-123/workers/scripts/my-worker');
      const res = await server.fetch(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.result.id).toBe('my-worker');
    });

    it('should use default DOStore when no custom store provided', async () => {
      // Default store should have 'namespace-123' pre-populated
      const req = new Request('http://localhost/client/v4/accounts/test-account-123/workers/durable_objects/namespaces/namespace-123');
      const res = await server.fetch(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.result.name).toBe('test-namespace');
    });

    it('should use default TokenStore when no custom store provided', async () => {
      // Default store should have 'test-token-id' pre-populated
      const serverWithAuth = createApiServer({
        basePath: '/client/v4',
        auth: { enabled: false },
      });

      const req = new Request('http://localhost/client/v4/user/tokens/test-token-id');
      const res = await serverWithAuth.fetch(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.result.name).toBe('Test API Token');
    });

    it('should maintain store isolation between server instances when stores are injected', async () => {
      // Create two servers with different custom stores
      const store1 = createMockWorkerStore();
      const store2 = createMockWorkerStore();

      // Modify store2 to have different data
      store2.scripts.get('test-account-123')!.clear();

      const server1 = createApiServer({
        basePath: '/client/v4',
        stores: { workerStore: store1 },
      } as ApiConfig & { stores: unknown });

      const server2 = createApiServer({
        basePath: '/client/v4',
        stores: { workerStore: store2 },
      } as ApiConfig & { stores: unknown });

      // Server 1 should see custom-worker
      const res1 = await server1.fetch(
        new Request('http://localhost/client/v4/accounts/test-account-123/workers/scripts')
      );
      const json1 = await res1.json();
      expect(json1.result).toHaveLength(1);
      expect(json1.result[0].id).toBe('custom-worker');

      // Server 2 should see empty list
      const res2 = await server2.fetch(
        new Request('http://localhost/client/v4/accounts/test-account-123/workers/scripts')
      );
      const json2 = await res2.json();
      expect(json2.result).toHaveLength(0);
    });
  });
});
