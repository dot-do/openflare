/**
 * @openflare/api - Worker deployment endpoints tests (openflare-946)
 *
 * Tests for CF-compatible Worker deployment API endpoints.
 * Matches Cloudflare's Workers API: /client/v4/accounts/:accountId/workers/scripts
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { createApiServer, type ApiServer } from '../src';

describe('Worker Deployment Endpoints', () => {
  let server: ApiServer;
  const accountId = 'test-account-123';

  beforeEach(() => {
    server = createApiServer({
      basePath: '/client/v4',
    });
  });

  describe('GET /accounts/:accountId/workers/scripts', () => {
    it('should list all worker scripts in account', async () => {
      const req = new Request(`http://localhost/client/v4/accounts/${accountId}/workers/scripts`);
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.success).toBe(true);
      expect(Array.isArray(json.result)).toBe(true);
      expect(json.result_info).toBeDefined();
    });

    it('should support pagination parameters', async () => {
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts?page=2&per_page=10`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.result_info.page).toBe(2);
      expect(json.result_info.per_page).toBe(10);
    });

    it('should return worker script metadata', async () => {
      const req = new Request(`http://localhost/client/v4/accounts/${accountId}/workers/scripts`);
      const res = await server.fetch(req);
      const json = await res.json();

      if (json.result.length > 0) {
        const script = json.result[0];
        expect(script).toMatchObject({
          id: expect.any(String),
          etag: expect.any(String),
          handlers: expect.any(Array),
          modified_on: expect.any(String),
          created_on: expect.any(String),
        });
      }
    });
  });

  describe('GET /accounts/:accountId/workers/scripts/:scriptName', () => {
    it('should get specific worker script details', async () => {
      const scriptName = 'my-worker';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/${scriptName}`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.result).toMatchObject({
        id: scriptName,
        etag: expect.any(String),
        handlers: expect.any(Array),
        modified_on: expect.any(String),
      });
    });

    it('should return 404 for non-existent script', async () => {
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/nonexistent-script`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(404);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.errors[0].code).toBe(10007); // Script not found
    });
  });

  describe('PUT /accounts/:accountId/workers/scripts/:scriptName', () => {
    it('should deploy a new worker script', async () => {
      const scriptName = 'new-worker';
      const scriptContent = `
        export default {
          async fetch(request) {
            return new Response('Hello World!');
          }
        }
      `;

      const formData = new FormData();
      formData.append('script', new Blob([scriptContent], { type: 'application/javascript' }));
      formData.append('metadata', JSON.stringify({
        main_module: 'worker.js',
        compatibility_date: '2024-01-01',
      }));

      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/${scriptName}`,
        {
          method: 'PUT',
          body: formData,
        }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.success).toBe(true);
      expect(json.result).toMatchObject({
        id: scriptName,
        etag: expect.any(String),
        handlers: expect.arrayContaining(['fetch']),
        modified_on: expect.any(String),
      });
    });

    it('should update an existing worker script', async () => {
      const scriptName = 'existing-worker';
      const updatedContent = `
        export default {
          async fetch(request) {
            return new Response('Updated!');
          }
        }
      `;

      const formData = new FormData();
      formData.append('script', new Blob([updatedContent], { type: 'application/javascript' }));
      formData.append('metadata', JSON.stringify({
        main_module: 'worker.js',
        compatibility_date: '2024-01-01',
      }));

      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/${scriptName}`,
        {
          method: 'PUT',
          body: formData,
        }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.result.id).toBe(scriptName);
      // ETag should change on update
      expect(json.result.etag).toBeTruthy();
    });

    it('should validate script syntax before deployment', async () => {
      const scriptName = 'invalid-worker';
      const invalidScript = `
        export default {
          async fetch(request {  // Missing closing paren
            return new Response('Hello');
          }
        }
      `;

      const formData = new FormData();
      formData.append('script', new Blob([invalidScript], { type: 'application/javascript' }));
      formData.append('metadata', JSON.stringify({
        main_module: 'worker.js',
      }));

      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/${scriptName}`,
        {
          method: 'PUT',
          body: formData,
        }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(400);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.errors[0].code).toBe(10021); // Script parse error
    });

    it('should handle multipart form data with bindings', async () => {
      const scriptName = 'worker-with-bindings';
      const scriptContent = `
        export default {
          async fetch(request, env) {
            return new Response(env.MY_VAR);
          }
        }
      `;

      const formData = new FormData();
      formData.append('script', new Blob([scriptContent], { type: 'application/javascript' }));
      formData.append('metadata', JSON.stringify({
        main_module: 'worker.js',
        compatibility_date: '2024-01-01',
        bindings: [
          { type: 'plain_text', name: 'MY_VAR', text: 'Hello' },
          { type: 'secret_text', name: 'SECRET', text: 'secret-value' },
          { type: 'kv_namespace', name: 'KV', namespace_id: 'kv-123' },
          { type: 'durable_object_namespace', name: 'DO', class_name: 'MyDO' },
        ],
      }));

      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/${scriptName}`,
        {
          method: 'PUT',
          body: formData,
        }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.success).toBe(true);
    });

    it('should support ES module format', async () => {
      const scriptName = 'esm-worker';

      const formData = new FormData();
      formData.append('worker.js', new Blob([`
        import { helper } from './helper.js';
        export default {
          async fetch(request) {
            return new Response(helper());
          }
        }
      `], { type: 'application/javascript' }));
      formData.append('helper.js', new Blob([`
        export function helper() { return 'Hello'; }
      `], { type: 'application/javascript' }));
      formData.append('metadata', JSON.stringify({
        main_module: 'worker.js',
        compatibility_date: '2024-01-01',
      }));

      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/${scriptName}`,
        {
          method: 'PUT',
          body: formData,
        }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
    });

    it('should reject scripts exceeding size limit', async () => {
      const scriptName = 'large-worker';
      // Create a script larger than 10MB limit
      const largeScript = 'x'.repeat(11 * 1024 * 1024);

      const formData = new FormData();
      formData.append('script', new Blob([largeScript], { type: 'application/javascript' }));
      formData.append('metadata', JSON.stringify({
        main_module: 'worker.js',
      }));

      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/${scriptName}`,
        {
          method: 'PUT',
          body: formData,
        }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.errors[0].code).toBe(10027); // Script size exceeded
    });
  });

  describe('DELETE /accounts/:accountId/workers/scripts/:scriptName', () => {
    it('should delete a worker script', async () => {
      const scriptName = 'worker-to-delete';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/${scriptName}`,
        { method: 'DELETE' }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.success).toBe(true);
      expect(json.result).toMatchObject({
        id: scriptName,
      });
    });

    it('should return 404 when deleting non-existent script', async () => {
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/nonexistent`,
        { method: 'DELETE' }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(404);
    });

    it('should support force delete with query param', async () => {
      const scriptName = 'worker-with-routes';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/${scriptName}?force=true`,
        { method: 'DELETE' }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
    });
  });

  describe('GET /accounts/:accountId/workers/scripts/:scriptName/content', () => {
    it('should download worker script content', async () => {
      const scriptName = 'my-worker';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/${scriptName}/content`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toContain('javascript');

      const content = await res.text();
      expect(content).toContain('export default');
    });

    it('should return multipart for multi-module workers', async () => {
      const scriptName = 'multi-module-worker';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/${scriptName}/content`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      // Could be multipart/form-data for multi-module workers
      const contentType = res.headers.get('Content-Type');
      expect(contentType?.includes('javascript') || contentType?.includes('multipart')).toBe(true);
    });
  });

  describe('Worker Settings', () => {
    it('should get worker script settings', async () => {
      const scriptName = 'my-worker';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/${scriptName}/settings`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.result).toMatchObject({
        bindings: expect.any(Array),
        compatibility_date: expect.any(String),
        compatibility_flags: expect.any(Array),
      });
    });

    it('should update worker script settings', async () => {
      const scriptName = 'my-worker';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/${scriptName}/settings`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bindings: [
              { type: 'plain_text', name: 'NEW_VAR', text: 'new-value' },
            ],
          }),
        }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.success).toBe(true);
    });
  });

  describe('Worker Secrets', () => {
    it('should list worker secrets (names only)', async () => {
      const scriptName = 'my-worker';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/${scriptName}/secrets`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.success).toBe(true);
      expect(Array.isArray(json.result)).toBe(true);
      // Secrets should only expose names, not values
      json.result.forEach((secret: { name: string; type: string }) => {
        expect(secret).toMatchObject({
          name: expect.any(String),
          type: 'secret_text',
        });
        expect(secret).not.toHaveProperty('text');
      });
    });

    it('should create a new secret', async () => {
      const scriptName = 'my-worker';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/${scriptName}/secrets`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'API_KEY',
            text: 'super-secret-key',
            type: 'secret_text',
          }),
        }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.success).toBe(true);
      expect(json.result).toMatchObject({
        name: 'API_KEY',
        type: 'secret_text',
      });
      // Should not echo back the secret value
      expect(json.result).not.toHaveProperty('text');
    });

    it('should delete a secret', async () => {
      const scriptName = 'my-worker';
      const secretName = 'OLD_SECRET';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/${scriptName}/secrets/${secretName}`,
        { method: 'DELETE' }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
    });
  });

  describe('Worker Versions', () => {
    it('should list worker script versions', async () => {
      const scriptName = 'my-worker';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/${scriptName}/versions`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.success).toBe(true);
      expect(Array.isArray(json.result)).toBe(true);
      if (json.result.length > 0) {
        expect(json.result[0]).toMatchObject({
          id: expect.any(String),
          number: expect.any(Number),
          created_on: expect.any(String),
        });
      }
    });

    it('should get specific version details', async () => {
      const scriptName = 'my-worker';
      const versionId = 'version-123';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/${scriptName}/versions/${versionId}`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.result).toMatchObject({
        id: versionId,
        number: expect.any(Number),
      });
    });
  });

  describe('Worker Subdomain', () => {
    it('should get workers subdomain status', async () => {
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/subdomain`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.result).toMatchObject({
        subdomain: expect.any(String),
      });
    });

    it('should register workers subdomain', async () => {
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/subdomain`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subdomain: 'my-subdomain',
          }),
        }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.success).toBe(true);
      expect(json.result.subdomain).toBe('my-subdomain');
    });
  });

  describe('Script Schedules (Cron Triggers)', () => {
    it('should list cron triggers for a script', async () => {
      const scriptName = 'my-worker';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/${scriptName}/schedules`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.success).toBe(true);
      expect(Array.isArray(json.result.schedules)).toBe(true);
    });

    it('should update cron triggers', async () => {
      const scriptName = 'my-worker';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/${scriptName}/schedules`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify([
            { cron: '*/5 * * * *' },  // Every 5 minutes
            { cron: '0 0 * * *' },     // Daily at midnight
          ]),
        }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.success).toBe(true);
      expect(json.result.schedules).toHaveLength(2);
    });
  });

  describe('Tail Logs', () => {
    it('should create tail session', async () => {
      const scriptName = 'my-worker';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/${scriptName}/tails`,
        { method: 'POST' }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.result).toMatchObject({
        id: expect.any(String),
        url: expect.any(String), // WebSocket URL
        expires_at: expect.any(String),
      });
    });

    it('should list active tail sessions', async () => {
      const scriptName = 'my-worker';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/${scriptName}/tails`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(json.success).toBe(true);
      expect(Array.isArray(json.result)).toBe(true);
    });

    it('should delete tail session', async () => {
      const scriptName = 'my-worker';
      const tailId = 'tail-123';
      const req = new Request(
        `http://localhost/client/v4/accounts/${accountId}/workers/scripts/${scriptName}/tails/${tailId}`,
        { method: 'DELETE' }
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
    });
  });
});
