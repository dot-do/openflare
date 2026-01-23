/**
 * @openflare/api - E2E Wrangler Integration Tests (openflare-1gj)
 *
 * Phase 1 RED tests for wrangler -> OpenFlare API -> workerd integration.
 * These tests are expected to FAIL initially because the full end-to-end
 * integration pipeline is not yet complete.
 *
 * Test flow:
 * 1. Start OpenFlare API server
 * 2. Deploy a Worker via wrangler-style API call
 * 3. Verify Worker is stored
 * 4. Make request to deployed Worker
 * 5. Verify response is correct
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import {
  createApiServer,
  WorkerdManager,
  getWorkerStore,
  resetStores,
  type ApiServer,
  type WorkerdConfig,
} from '../src';

describe('E2E Wrangler Integration', () => {
  let server: ApiServer;
  let manager: WorkerdManager;
  const TEST_ACCOUNT_ID = 'test-account-e2e';
  const TEST_SCRIPT_NAME = 'hello-worker';
  const BASE_URL = 'http://localhost';

  beforeAll(() => {
    // Create the API server with authentication disabled for E2E testing
    server = createApiServer({
      basePath: '/client/v4',
      enableCors: true,
    });

    // Create workerd manager
    manager = new WorkerdManager({
      binaryPath: '/usr/local/bin/workerd',
      socketDir: '/tmp/openflare/e2e-test',
    });
  });

  afterAll(async () => {
    await manager.stopAll();
  });

  beforeEach(() => {
    // Reset stores between tests for isolation
    resetStores();
  });

  afterEach(async () => {
    await manager.stopAll();
  });

  describe('Phase 1: API Server Startup', () => {
    it('should start the OpenFlare API server', async () => {
      // Verify server is responsive
      const req = new Request(`${BASE_URL}/client/v4/ping`);
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.result.status).toBe('ok');
    });

    it('should expose the workers API endpoint', async () => {
      const req = new Request(`${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts`);
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      // Initially empty
      expect(json.result).toEqual([]);
    });
  });

  describe('Phase 2: Deploy Worker via Wrangler-style API', () => {
    const simpleWorkerScript = `
      export default {
        async fetch(request, env, ctx) {
          return new Response('Hello from OpenFlare!');
        }
      }
    `;

    it('should accept worker deployment via PUT /accounts/:id/workers/scripts/:name', async () => {
      // Wrangler deploys workers using PUT with the script content
      const req = new Request(
        `${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts/${TEST_SCRIPT_NAME}`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/javascript',
          },
          body: simpleWorkerScript,
        }
      );

      const res = await server.fetch(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.result.id).toBe(TEST_SCRIPT_NAME);
      expect(json.result.etag).toBeTruthy();
    });

    it('should accept worker deployment via multipart form data (ES modules)', async () => {
      const formData = new FormData();

      // Main module
      formData.append('worker.js', new Blob([simpleWorkerScript], { type: 'application/javascript' }), 'worker.js');

      // Metadata (wrangler sends this)
      const metadata = {
        main_module: 'worker.js',
        compatibility_date: '2024-01-01',
        compatibility_flags: ['nodejs_compat'],
        bindings: [],
      };
      formData.append('metadata', JSON.stringify(metadata));

      const req = new Request(
        `${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts/es-module-worker`,
        {
          method: 'PUT',
          body: formData,
        }
      );

      const res = await server.fetch(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.result.id).toBe('es-module-worker');
    });

    it('should handle worker deployment with bindings', async () => {
      const workerWithBindings = `
        export default {
          async fetch(request, env, ctx) {
            return new Response(env.MY_VAR);
          }
        }
      `;

      const formData = new FormData();
      formData.append('worker.js', new Blob([workerWithBindings], { type: 'application/javascript' }), 'worker.js');

      const metadata = {
        main_module: 'worker.js',
        compatibility_date: '2024-01-01',
        bindings: [
          { type: 'plain_text', name: 'MY_VAR', text: 'Hello Binding!' },
        ],
      };
      formData.append('metadata', JSON.stringify(metadata));

      const req = new Request(
        `${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts/binding-worker`,
        {
          method: 'PUT',
          body: formData,
        }
      );

      const res = await server.fetch(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
    });
  });

  describe('Phase 3: Verify Worker is Stored', () => {
    const workerScript = `
      export default {
        async fetch(request) {
          return new Response('Stored Worker');
        }
      }
    `;

    beforeEach(async () => {
      // Deploy a worker first
      const req = new Request(
        `${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts/${TEST_SCRIPT_NAME}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/javascript' },
          body: workerScript,
        }
      );
      await server.fetch(req);
    });

    it('should list deployed worker in scripts list', async () => {
      const req = new Request(`${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts`);
      const res = await server.fetch(req);
      const json = await res.json();

      expect(json.success).toBe(true);
      expect(json.result.length).toBeGreaterThan(0);
      expect(json.result.some((s: { id: string }) => s.id === TEST_SCRIPT_NAME)).toBe(true);
    });

    it('should retrieve worker details via GET', async () => {
      const req = new Request(
        `${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts/${TEST_SCRIPT_NAME}`
      );
      const res = await server.fetch(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.result.id).toBe(TEST_SCRIPT_NAME);
      expect(json.result.etag).toBeTruthy();
      expect(json.result.handlers).toContain('fetch');
    });

    it('should retrieve worker script content', async () => {
      const req = new Request(
        `${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts/${TEST_SCRIPT_NAME}/content`
      );
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toBe('application/javascript');

      const content = await res.text();
      expect(content).toContain('export default');
      expect(content).toContain('fetch');
    });

    it('should store worker in internal store correctly', () => {
      const store = getWorkerStore();
      const script = store.getScript(TEST_ACCOUNT_ID, TEST_SCRIPT_NAME);

      expect(script).toBeDefined();
      expect(script?.id).toBe(TEST_SCRIPT_NAME);
      expect(script?.script).toContain('Stored Worker');
    });
  });

  describe('Phase 4: Execute Deployed Worker (RED - Expected to Fail)', () => {
    /**
     * This is the core E2E test - deploying a worker via the API and then
     * executing it through workerd. This should FAIL in Phase 1 because
     * the integration between API storage and workerd execution is not complete.
     */

    const executableWorker = `
      export default {
        async fetch(request, env, ctx) {
          const url = new URL(request.url);
          if (url.pathname === '/json') {
            return Response.json({ message: 'Hello from OpenFlare', timestamp: Date.now() });
          }
          if (url.pathname === '/echo') {
            const body = await request.text();
            return new Response(body);
          }
          return new Response('Hello from OpenFlare!');
        }
      }
    `;

    it('should spawn workerd process for deployed worker', async () => {
      // First deploy the worker via API
      const deployReq = new Request(
        `${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts/${TEST_SCRIPT_NAME}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/javascript' },
          body: executableWorker,
        }
      );
      const deployRes = await server.fetch(deployReq);
      expect(deployRes.status).toBe(200);

      // Get the stored script
      const store = getWorkerStore();
      const script = store.getScript(TEST_ACCOUNT_ID, TEST_SCRIPT_NAME);
      expect(script).toBeDefined();

      // Create workerd config from stored script
      // This is the integration point that needs to be implemented
      const workerdConfig: WorkerdConfig = {
        workers: [
          {
            name: TEST_SCRIPT_NAME,
            script: script!.script!,
            compatibilityDate: script!.settings?.compatibility_date || '2024-01-01',
            compatibilityFlags: script!.settings?.compatibility_flags || [],
          },
        ],
        socket: { port: 0 },
      };

      // Spawn workerd process
      const process = await manager.spawn(workerdConfig);

      expect(process).toBeDefined();
      expect(process.id).toBeTruthy();
      expect(process.status).toBe('running');
      expect(process.port).toBeGreaterThan(0);
    });

    it('should execute deployed worker and return correct response', async () => {
      // Deploy worker
      const deployReq = new Request(
        `${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts/${TEST_SCRIPT_NAME}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/javascript' },
          body: executableWorker,
        }
      );
      await server.fetch(deployReq);

      // Get stored script and spawn workerd
      const store = getWorkerStore();
      const script = store.getScript(TEST_ACCOUNT_ID, TEST_SCRIPT_NAME);

      const workerdConfig: WorkerdConfig = {
        workers: [
          {
            name: TEST_SCRIPT_NAME,
            script: script!.script!,
          },
        ],
        socket: { port: 0 },
      };

      const process = await manager.spawn(workerdConfig);

      // Make request to the worker
      const workerReq = new Request('http://localhost/');
      const workerRes = await manager.fetch(process.id, workerReq);

      expect(workerRes.status).toBe(200);
      const text = await workerRes.text();
      expect(text).toBe('Hello from OpenFlare!');
    });

    it('should handle JSON responses from deployed worker', async () => {
      // Deploy worker
      const deployReq = new Request(
        `${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts/${TEST_SCRIPT_NAME}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/javascript' },
          body: executableWorker,
        }
      );
      await server.fetch(deployReq);

      const store = getWorkerStore();
      const script = store.getScript(TEST_ACCOUNT_ID, TEST_SCRIPT_NAME);

      const workerdConfig: WorkerdConfig = {
        workers: [
          {
            name: TEST_SCRIPT_NAME,
            script: script!.script!,
          },
        ],
        socket: { port: 0 },
      };

      const process = await manager.spawn(workerdConfig);

      // Make request to /json endpoint
      const workerReq = new Request('http://localhost/json');
      const workerRes = await manager.fetch(process.id, workerReq);

      expect(workerRes.status).toBe(200);
      const json = await workerRes.json();
      expect(json.message).toBe('Hello from OpenFlare');
      expect(json.timestamp).toBeDefined();
    });

    it('should forward request body to deployed worker', async () => {
      // Deploy worker
      const deployReq = new Request(
        `${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts/${TEST_SCRIPT_NAME}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/javascript' },
          body: executableWorker,
        }
      );
      await server.fetch(deployReq);

      const store = getWorkerStore();
      const script = store.getScript(TEST_ACCOUNT_ID, TEST_SCRIPT_NAME);

      const workerdConfig: WorkerdConfig = {
        workers: [
          {
            name: TEST_SCRIPT_NAME,
            script: script!.script!,
          },
        ],
        socket: { port: 0 },
      };

      const process = await manager.spawn(workerdConfig);

      // Make request with body to /echo endpoint
      const workerReq = new Request('http://localhost/echo', {
        method: 'POST',
        body: 'Echo this message!',
      });
      const workerRes = await manager.fetch(process.id, workerReq);

      expect(workerRes.status).toBe(200);
      const text = await workerRes.text();
      expect(text).toBe('Echo this message!');
    });
  });

  describe('Phase 5: End-to-End Pipeline Verification (RED - Expected to Fail)', () => {
    /**
     * These tests verify the complete pipeline from wrangler-style deployment
     * through to worker execution. They test the integration that doesn't exist yet.
     */

    it('should provide unified deployment-to-execution pipeline', async () => {
      const workerScript = `
        export default {
          async fetch(request) {
            return new Response('Pipeline Test Success');
          }
        }
      `;

      // Step 1: Deploy via API (wrangler-style)
      const deployReq = new Request(
        `${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts/pipeline-test`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/javascript' },
          body: workerScript,
        }
      );
      const deployRes = await server.fetch(deployReq);
      expect(deployRes.status).toBe(200);

      // Step 2: Verify storage
      const listReq = new Request(
        `${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts`
      );
      const listRes = await server.fetch(listReq);
      const listJson = await listRes.json();
      expect(listJson.result.some((s: { id: string }) => s.id === 'pipeline-test')).toBe(true);

      // Step 3: Create workerd process from stored script
      const store = getWorkerStore();
      const script = store.getScript(TEST_ACCOUNT_ID, 'pipeline-test');
      expect(script).toBeDefined();

      const process = await manager.spawn({
        workers: [{ name: 'pipeline-test', script: script!.script! }],
        socket: { port: 0 },
      });

      // Step 4: Execute and verify
      const execReq = new Request('http://localhost/');
      const execRes = await manager.fetch(process.id, execReq);
      expect(await execRes.text()).toBe('Pipeline Test Success');
    });

    it('should handle worker updates through the pipeline', async () => {
      const v1Script = `
        export default {
          async fetch(request) {
            return new Response('Version 1');
          }
        }
      `;

      const v2Script = `
        export default {
          async fetch(request) {
            return new Response('Version 2');
          }
        }
      `;

      // Deploy v1
      await server.fetch(
        new Request(
          `${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts/versioned-worker`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/javascript' },
            body: v1Script,
          }
        )
      );

      // Spawn and verify v1
      const store = getWorkerStore();
      let script = store.getScript(TEST_ACCOUNT_ID, 'versioned-worker');
      let process = await manager.spawn({
        workers: [{ name: 'versioned-worker', script: script!.script! }],
        socket: { port: 0 },
      });

      let res = await manager.fetch(process.id, new Request('http://localhost/'));
      expect(await res.text()).toBe('Version 1');

      // Deploy v2
      await server.fetch(
        new Request(
          `${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts/versioned-worker`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/javascript' },
            body: v2Script,
          }
        )
      );

      // Hot reload and verify v2
      script = store.getScript(TEST_ACCOUNT_ID, 'versioned-worker');
      await manager.reload(process.id, {
        workers: [{ name: 'versioned-worker', script: script!.script! }],
      });

      res = await manager.fetch(process.id, new Request('http://localhost/'));
      expect(await res.text()).toBe('Version 2');
    });

    it('should support Durable Objects through the pipeline', async () => {
      const doWorkerScript = `
        export class Counter {
          constructor(state, env) {
            this.state = state;
            this.count = 0;
          }

          async fetch(request) {
            this.count++;
            return new Response(String(this.count));
          }
        }

        export default {
          async fetch(request, env) {
            const id = env.COUNTER.idFromName('e2e-test');
            const stub = env.COUNTER.get(id);
            return stub.fetch(request);
          }
        }
      `;

      // Deploy DO worker via API
      const formData = new FormData();
      formData.append(
        'worker.js',
        new Blob([doWorkerScript], { type: 'application/javascript' }),
        'worker.js'
      );

      const metadata = {
        main_module: 'worker.js',
        compatibility_date: '2024-01-01',
        bindings: [
          {
            type: 'durable_object_namespace',
            name: 'COUNTER',
            class_name: 'Counter',
          },
        ],
      };
      formData.append('metadata', JSON.stringify(metadata));

      const deployRes = await server.fetch(
        new Request(
          `${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts/do-worker`,
          {
            method: 'PUT',
            body: formData,
          }
        )
      );
      expect(deployRes.status).toBe(200);

      // Get stored script and spawn with DO config
      const store = getWorkerStore();
      const script = store.getScript(TEST_ACCOUNT_ID, 'do-worker');

      const process = await manager.spawn({
        workers: [
          {
            name: 'do-worker',
            script: script!.script!,
            bindings: [
              {
                type: 'durableObjectNamespace',
                name: 'COUNTER',
                className: 'Counter',
              },
            ],
            durableObjects: [
              {
                className: 'Counter',
                uniqueKey: 'e2e-counter-key',
              },
            ],
          },
        ],
        socket: { port: 0 },
      });

      // Execute and verify DO state
      const res1 = await manager.fetch(process.id, new Request('http://localhost/'));
      expect(await res1.text()).toBe('1');

      const res2 = await manager.fetch(process.id, new Request('http://localhost/'));
      expect(await res2.text()).toBe('2');
    });
  });

  describe('Wrangler CLI Compatibility', () => {
    /**
     * Tests that verify API compatibility with wrangler CLI expectations.
     * These ensure OpenFlare can be used as a drop-in replacement for
     * Cloudflare's API when using wrangler.
     */

    it('should return proper response format for wrangler deploy', async () => {
      const req = new Request(
        `${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts/${TEST_SCRIPT_NAME}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/javascript' },
          body: 'export default { fetch() { return new Response("OK"); } }',
        }
      );
      const res = await server.fetch(req);
      const json = await res.json();

      // Wrangler expects this specific response format
      expect(json).toMatchObject({
        success: true,
        errors: [],
        messages: [],
        result: {
          id: TEST_SCRIPT_NAME,
          etag: expect.any(String),
          handlers: expect.any(Array),
          modified_on: expect.any(String),
          created_on: expect.any(String),
        },
      });
    });

    it('should support wrangler tail API endpoint', async () => {
      // First deploy a worker
      await server.fetch(
        new Request(
          `${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts/${TEST_SCRIPT_NAME}`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/javascript' },
            body: 'export default { fetch() { return new Response("OK"); } }',
          }
        )
      );

      // Create a tail session (wrangler tail uses this)
      const tailReq = new Request(
        `${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts/${TEST_SCRIPT_NAME}/tails`,
        { method: 'POST' }
      );
      const tailRes = await server.fetch(tailReq);
      const json = await tailRes.json();

      expect(json.success).toBe(true);
      expect(json.result.id).toBeTruthy();
      expect(json.result.url).toContain('wss://');
      expect(json.result.expires_at).toBeTruthy();
    });

    it('should support wrangler versions API', async () => {
      // Deploy a worker
      await server.fetch(
        new Request(
          `${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts/${TEST_SCRIPT_NAME}`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/javascript' },
            body: 'export default { fetch() { return new Response("v1"); } }',
          }
        )
      );

      // Get versions (wrangler uses this)
      const versionsReq = new Request(
        `${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts/${TEST_SCRIPT_NAME}/versions`
      );
      const versionsRes = await server.fetch(versionsReq);
      const json = await versionsRes.json();

      expect(json.success).toBe(true);
      expect(Array.isArray(json.result)).toBe(true);
      expect(json.result.length).toBeGreaterThan(0);
      expect(json.result[0]).toMatchObject({
        id: expect.any(String),
        number: expect.any(Number),
        created_on: expect.any(String),
      });
    });

    it('should support wrangler secrets API', async () => {
      // Deploy a worker
      await server.fetch(
        new Request(
          `${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts/${TEST_SCRIPT_NAME}`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/javascript' },
            body: 'export default { fetch(r, env) { return new Response(env.SECRET); } }',
          }
        )
      );

      // Set a secret (wrangler secret put)
      const secretReq = new Request(
        `${BASE_URL}/client/v4/accounts/${TEST_ACCOUNT_ID}/workers/scripts/${TEST_SCRIPT_NAME}/secrets`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'SECRET', type: 'secret_text' }),
        }
      );
      const secretRes = await server.fetch(secretReq);
      const json = await secretRes.json();

      expect(json.success).toBe(true);
      expect(json.result.name).toBe('SECRET');
    });
  });
});
