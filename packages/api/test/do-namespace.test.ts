/**
 * @openflare/api - Durable Object namespace management endpoints tests (openflare-spz)
 *
 * Tests for CF-compatible Durable Objects namespace API endpoints.
 * Matches Cloudflare's DO API: /client/v4/accounts/:accountId/workers/durable_objects
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { createApiServer, type ApiServer } from '../src';

describe('Durable Object Namespace Management Endpoints', () => {
  let server: ApiServer;
  const accountId = 'test-account-123';

  beforeEach(() => {
    server = createApiServer({
      basePath: '/client/v4',
    });
  });

  describe('GET /accounts/:accountId/workers/durable_objects/namespaces', () => {
    it('should list all DO namespaces in account', async () => {
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.success).toBe(true);
      expect(Array.isArray(json.result)).toBe(true);
      expect(json.result_info).toBeDefined();
    });

    it('should return namespace metadata', async () => {
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces`
      );
      const res = await server.fetch(req);
      const json = await res.json();

      if (json.result.length > 0) {
        const namespace = json.result[0];
        expect(namespace).toMatchObject({
          id: expect.any(String),
          name: expect.any(String),
          class: expect.any(String),
          script: expect.any(String),
        });
      }
    });

    it('should support pagination', async () => {
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces?page=1&per_page=20`
      );
      const res = await server.fetch(req);
      const json = await res.json();

      expect(json.result_info).toMatchObject({
        page: 1,
        per_page: 20,
        total_count: expect.any(Number),
        total_pages: expect.any(Number),
      });
    });
  });

  describe('GET /accounts/:accountId/workers/durable_objects/namespaces/:namespaceId', () => {
    it('should get specific namespace details', async () => {
      const namespaceId = 'namespace-123';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces/${namespaceId}`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.result).toMatchObject({
        id: namespaceId,
        name: expect.any(String),
        class: expect.any(String),
        script: expect.any(String),
      });
    });

    it('should return 404 for non-existent namespace', async () => {
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces/nonexistent`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(404);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.errors[0].code).toBe(10062); // Namespace not found
    });
  });

  describe('POST /accounts/:accountId/workers/durable_objects/namespaces', () => {
    it('should create a new DO namespace', async () => {
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'my-do-namespace',
            script: 'my-worker',
            class: 'MyDurableObject',
          }),
        }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.success).toBe(true);
      expect(json.result).toMatchObject({
        id: expect.any(String),
        name: 'my-do-namespace',
        class: 'MyDurableObject',
        script: 'my-worker',
      });
    });

    it('should validate required fields', async () => {
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'my-do-namespace',
            // Missing class and script
          }),
        }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(400);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.errors[0].code).toBe(6003); // Validation error
    });

    it('should reject duplicate namespace names', async () => {
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'existing-namespace',
            script: 'my-worker',
            class: 'MyDO',
          }),
        }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(409);
      const json = await res.json();

      expect(json.errors[0].code).toBe(10060); // Namespace already exists
    });

    it('should validate class exists in script', async () => {
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'new-namespace',
            script: 'my-worker',
            class: 'NonExistentClass',
          }),
        }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(400);
      const json = await res.json();

      expect(json.errors[0].code).toBe(10061); // Class not found in script
    });
  });

  describe('DELETE /accounts/:accountId/workers/durable_objects/namespaces/:namespaceId', () => {
    it('should delete a DO namespace', async () => {
      const namespaceId = 'namespace-to-delete';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces/${namespaceId}`,
        { method: 'DELETE' }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.success).toBe(true);
      expect(json.result).toMatchObject({
        id: namespaceId,
      });
    });

    it('should return 404 when deleting non-existent namespace', async () => {
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces/nonexistent`,
        { method: 'DELETE' }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(404);
    });

    it('should prevent deletion of namespace with active objects', async () => {
      const namespaceId = 'namespace-with-objects';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces/${namespaceId}`,
        { method: 'DELETE' }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(409);
      const json = await res.json();

      expect(json.errors[0].code).toBe(10063); // Namespace has active objects
    });

    it('should support force deletion', async () => {
      const namespaceId = 'namespace-with-objects';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces/${namespaceId}?force=true`,
        { method: 'DELETE' }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
    });
  });

  describe('GET /accounts/:accountId/workers/durable_objects/namespaces/:namespaceId/objects', () => {
    it('should list objects in a namespace', async () => {
      const namespaceId = 'namespace-123';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces/${namespaceId}/objects`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.success).toBe(true);
      expect(Array.isArray(json.result)).toBe(true);
    });

    it('should return object metadata', async () => {
      const namespaceId = 'namespace-123';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces/${namespaceId}/objects`
      );
      const res = await server.fetch(req);
      const json = await res.json();

      if (json.result.length > 0) {
        const obj = json.result[0];
        expect(obj).toMatchObject({
          id: expect.any(String),
          hasStoredData: expect.any(Boolean),
        });
      }
    });

    it('should support cursor-based pagination', async () => {
      const namespaceId = 'namespace-123';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces/${namespaceId}/objects?limit=10`
      );
      const res = await server.fetch(req);
      const json = await res.json();

      expect(json.result_info).toMatchObject({
        cursor: expect.any(String),
      });
    });

    it('should continue pagination with cursor', async () => {
      const namespaceId = 'namespace-123';
      const cursor = 'next-page-cursor';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces/${namespaceId}/objects?cursor=${cursor}`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
    });
  });

  describe('GET /accounts/:accountId/workers/durable_objects/namespaces/:namespaceId/objects/:objectId', () => {
    it('should get specific object details', async () => {
      const namespaceId = 'namespace-123';
      const objectId = 'object-abc';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces/${namespaceId}/objects/${objectId}`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.result).toMatchObject({
        id: objectId,
        hasStoredData: expect.any(Boolean),
      });
    });

    it('should return 404 for non-existent object', async () => {
      const namespaceId = 'namespace-123';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces/${namespaceId}/objects/nonexistent`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(404);
    });
  });

  describe('DO Object Storage Operations', () => {
    const namespaceId = 'namespace-123';
    const objectId = 'object-abc';
    const basePath = `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces/${namespaceId}/objects/${objectId}`;

    describe('Storage Keys', () => {
      it('should list storage keys for an object', async () => {
        const req = new Request(`${basePath}/storage/keys`);
        const res = await server.fetch(req);

        expect(res.status).toBe(200);
        const json = await res.json();

        expect(json.success).toBe(true);
        expect(Array.isArray(json.result)).toBe(true);
      });

      it('should support key prefix filtering', async () => {
        const req = new Request(`${basePath}/storage/keys?prefix=user:`);
        const res = await server.fetch(req);

        expect(res.status).toBe(200);
        const json = await res.json();

        json.result.forEach((key: string) => {
          expect(key.startsWith('user:')).toBe(true);
        });
      });

      it('should support limit parameter', async () => {
        const req = new Request(`${basePath}/storage/keys?limit=5`);
        const res = await server.fetch(req);
        const json = await res.json();

        expect(json.result.length).toBeLessThanOrEqual(5);
      });
    });

    describe('Storage Values', () => {
      it('should get storage value by key', async () => {
        const key = 'test-key';
        const req = new Request(`${basePath}/storage/values/${key}`);
        const res = await server.fetch(req);

        expect(res.status).toBe(200);
        const json = await res.json();

        expect(json.result).toBeDefined();
      });

      it('should return 404 for non-existent key', async () => {
        const req = new Request(`${basePath}/storage/values/nonexistent-key`);
        const res = await server.fetch(req);

        expect(res.status).toBe(404);
      });

      it('should put storage value', async () => {
        const key = 'new-key';
        const req = new Request(`${basePath}/storage/values/${key}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ value: 'test-value' }),
        });
        const res = await server.fetch(req);

        expect(res.status).toBe(200);
        const json = await res.json();

        expect(json.success).toBe(true);
      });

      it('should delete storage value', async () => {
        const key = 'key-to-delete';
        const req = new Request(`${basePath}/storage/values/${key}`, {
          method: 'DELETE',
        });
        const res = await server.fetch(req);

        expect(res.status).toBe(200);
      });
    });

    describe('Storage Bulk Operations', () => {
      it('should get multiple values at once', async () => {
        const req = new Request(`${basePath}/storage/values`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            keys: ['key1', 'key2', 'key3'],
          }),
        });
        const res = await server.fetch(req);

        expect(res.status).toBe(200);
        const json = await res.json();

        expect(json.result).toMatchObject({
          key1: expect.anything(),
          key2: expect.anything(),
          key3: expect.anything(),
        });
      });

      it('should put multiple values at once', async () => {
        const req = new Request(`${basePath}/storage/values`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            values: {
              key1: 'value1',
              key2: 'value2',
              key3: 'value3',
            },
          }),
        });
        const res = await server.fetch(req);

        expect(res.status).toBe(200);
        const json = await res.json();

        expect(json.success).toBe(true);
        expect(json.result.written).toBe(3);
      });

      it('should delete multiple keys at once', async () => {
        const req = new Request(`${basePath}/storage/values`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            keys: ['key1', 'key2', 'key3'],
          }),
        });
        const res = await server.fetch(req);

        expect(res.status).toBe(200);
        const json = await res.json();

        expect(json.result.deleted).toBe(3);
      });
    });
  });

  describe('DO Alarms Management', () => {
    const namespaceId = 'namespace-123';
    const objectId = 'object-abc';
    const basePath = `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces/${namespaceId}/objects/${objectId}`;

    it('should get alarm for an object', async () => {
      const req = new Request(`${basePath}/alarm`);
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.result).toMatchObject({
        scheduledTime: expect.any(String),
      });
    });

    it('should return null when no alarm is set', async () => {
      // Use object-xyz which has no alarm set in the test data
      const noAlarmPath = `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces/namespace-123/objects/object-xyz`;
      const req = new Request(`${noAlarmPath}/alarm`);
      const res = await server.fetch(req);
      const json = await res.json();

      // When no alarm, result should be null or have scheduledTime: null
      expect(json.result === null || json.result.scheduledTime === null).toBe(true);
    });

    it('should set alarm for an object', async () => {
      const req = new Request(`${basePath}/alarm`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scheduledTime: new Date(Date.now() + 60000).toISOString(),
        }),
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.success).toBe(true);
    });

    it('should delete alarm for an object', async () => {
      const req = new Request(`${basePath}/alarm`, {
        method: 'DELETE',
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
    });
  });

  describe('DO WebSocket Hibernation', () => {
    const namespaceId = 'namespace-123';
    const objectId = 'object-abc';
    const basePath = `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces/${namespaceId}/objects/${objectId}`;

    it('should get hibernated websocket connections', async () => {
      const req = new Request(`${basePath}/websockets`);
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.success).toBe(true);
      expect(Array.isArray(json.result)).toBe(true);
    });

    it('should return websocket connection details', async () => {
      const req = new Request(`${basePath}/websockets`);
      const res = await server.fetch(req);
      const json = await res.json();

      if (json.result.length > 0) {
        const ws = json.result[0];
        expect(ws).toMatchObject({
          id: expect.any(String),
          state: expect.stringMatching(/^(hibernated|active)$/),
        });
      }
    });
  });

  describe('DO Migrations', () => {
    it('should list available migrations', async () => {
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/migrations`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.success).toBe(true);
      expect(Array.isArray(json.result)).toBe(true);
    });

    it('should get migration details', async () => {
      const migrationId = 'migration-123';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/migrations/${migrationId}`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.result).toMatchObject({
        id: migrationId,
        status: expect.any(String),
        old_class: expect.any(String),
        new_class: expect.any(String),
      });
    });

    it('should create a new migration', async () => {
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/migrations`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tag: 'v2',
            new_classes: ['NewDO'],
            renamed_classes: [
              { from: 'OldDO', to: 'RenamedDO' },
            ],
            deleted_classes: ['ObsoleteDO'],
          }),
        }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.success).toBe(true);
      expect(json.result).toMatchObject({
        id: expect.any(String),
        tag: 'v2',
      });
    });
  });

  describe('DO Analytics', () => {
    const namespaceId = 'namespace-123';

    it('should get namespace analytics', async () => {
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces/${namespaceId}/analytics`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.result).toMatchObject({
        objectCount: expect.any(Number),
        storageBytes: expect.any(Number),
        requestsPerDay: expect.any(Number),
      });
    });

    it('should support time range parameters', async () => {
      const since = new Date(Date.now() - 86400000).toISOString();
      const until = new Date().toISOString();
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/durable_objects/namespaces/${namespaceId}/analytics?since=${since}&until=${until}`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.result.timeseries).toBeDefined();
    });
  });
});
