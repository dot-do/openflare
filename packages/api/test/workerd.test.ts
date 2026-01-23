/**
 * @openflare/api - Workerd integration tests (openflare-2xw)
 *
 * Tests for workerd runtime integration.
 * OpenFlare uses workerd as its underlying runtime for Worker execution.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  WorkerdManager,
  WorkerdConfig,
  WorkerdProcess,
  createWorkerdConfig,
  parseCapnpConfig,
} from '../src';

describe('Workerd Integration', () => {
  let manager: WorkerdManager;

  beforeEach(() => {
    manager = new WorkerdManager({
      binaryPath: '/usr/local/bin/workerd',
      socketDir: '/tmp/openflare/sockets',
    });
  });

  afterEach(async () => {
    await manager.stopAll();
  });

  describe('WorkerdManager', () => {
    it('should create a workerd manager instance', () => {
      expect(manager).toBeDefined();
      expect(typeof manager.spawn).toBe('function');
      expect(typeof manager.stop).toBe('function');
    });

    it('should detect workerd binary', async () => {
      const version = await manager.getVersion();
      expect(version).toMatch(/^\d+\.\d+/);
    });

    it('should throw if workerd binary not found', async () => {
      const badManager = new WorkerdManager({
        binaryPath: '/nonexistent/workerd',
      });

      await expect(badManager.getVersion()).rejects.toThrow('workerd binary not found');
    });

    it('should list running workerd processes', async () => {
      const processes = await manager.listProcesses();
      expect(Array.isArray(processes)).toBe(true);
    });
  });

  describe('Workerd Configuration', () => {
    it('should create valid capnp configuration', () => {
      const config = createWorkerdConfig({
        workers: [
          {
            name: 'test-worker',
            script: 'export default { fetch() { return new Response("OK"); } }',
            compatibilityDate: '2024-01-01',
          },
        ],
      });

      expect(config).toContain('using Workerd');
      expect(config).toContain('test-worker');
      expect(config).toContain('compatibilityDate');
    });

    it('should include socket configuration', () => {
      const config = createWorkerdConfig({
        workers: [
          {
            name: 'test-worker',
            script: 'export default { fetch() {} }',
          },
        ],
        socket: {
          address: '0.0.0.0',
          port: 8787,
        },
      });

      expect(config).toContain('address = "0.0.0.0:8787"');
    });

    it('should configure Unix domain socket', () => {
      const config = createWorkerdConfig({
        workers: [
          {
            name: 'test-worker',
            script: 'export default { fetch() {} }',
          },
        ],
        socket: {
          unix: '/tmp/test-worker.sock',
        },
      });

      expect(config).toContain('unix = "/tmp/test-worker.sock"');
    });

    it('should include bindings in configuration', () => {
      const config = createWorkerdConfig({
        workers: [
          {
            name: 'test-worker',
            script: 'export default { fetch(req, env) { return new Response(env.MY_VAR); } }',
            bindings: [
              { type: 'text', name: 'MY_VAR', value: 'hello' },
              { type: 'json', name: 'CONFIG', value: { key: 'value' } },
            ],
          },
        ],
      });

      expect(config).toContain('MY_VAR');
      expect(config).toContain('text = "hello"');
    });

    it('should configure Durable Object bindings', () => {
      const config = createWorkerdConfig({
        workers: [
          {
            name: 'test-worker',
            script: 'export default { fetch() {} }',
            bindings: [
              {
                type: 'durableObjectNamespace',
                name: 'MY_DO',
                className: 'MyDurableObject',
              },
            ],
            durableObjects: [
              {
                className: 'MyDurableObject',
                uniqueKey: 'my-do-key',
              },
            ],
          },
        ],
      });

      expect(config).toContain('durableObjectNamespace');
      expect(config).toContain('MyDurableObject');
      expect(config).toContain('uniqueKey');
    });

    it('should parse capnp configuration', () => {
      const capnp = `
        using Workerd = import "/workerd/workerd.capnp";

        const config :Workerd.Config = (
          services = [
            ( name = "main", worker = .mainWorker ),
          ],
        );
      `;

      const parsed = parseCapnpConfig(capnp);

      expect(parsed.services).toBeDefined();
      expect(parsed.services[0].name).toBe('main');
    });
  });

  describe('Worker Process Management', () => {
    it('should spawn a workerd process', async () => {
      const config: WorkerdConfig = {
        workers: [
          {
            name: 'spawn-test',
            script: 'export default { fetch() { return new Response("Hello"); } }',
          },
        ],
        socket: { port: 0 }, // Random port
      };

      const process = await manager.spawn(config);

      expect(process).toBeDefined();
      expect(process.id).toBeTruthy();
      expect(process.status).toBe('running');
    });

    it('should return assigned port for random port assignment', async () => {
      const config: WorkerdConfig = {
        workers: [
          {
            name: 'port-test',
            script: 'export default { fetch() { return new Response("OK"); } }',
          },
        ],
        socket: { port: 0 },
      };

      const process = await manager.spawn(config);

      expect(process.port).toBeGreaterThan(0);
      expect(process.port).toBeLessThan(65536);
    });

    it('should stop a running workerd process', async () => {
      const config: WorkerdConfig = {
        workers: [
          {
            name: 'stop-test',
            script: 'export default { fetch() { return new Response("OK"); } }',
          },
        ],
      };

      const process = await manager.spawn(config);
      await manager.stop(process.id);

      expect(process.status).toBe('stopped');
    });

    it('should handle process crash gracefully', async () => {
      const config: WorkerdConfig = {
        workers: [
          {
            name: 'crash-test',
            // Invalid script that will crash
            script: 'invalid javascript {{{}',
          },
        ],
      };

      await expect(manager.spawn(config)).rejects.toThrow();
    });

    it('should emit events for process lifecycle', async () => {
      const events: string[] = [];

      manager.on('spawn', (process) => events.push(`spawn:${process.id}`));
      manager.on('stop', (process) => events.push(`stop:${process.id}`));
      manager.on('error', (err) => events.push(`error:${err.message}`));

      const config: WorkerdConfig = {
        workers: [
          {
            name: 'events-test',
            script: 'export default { fetch() { return new Response("OK"); } }',
          },
        ],
      };

      const process = await manager.spawn(config);
      await manager.stop(process.id);

      expect(events).toContain(`spawn:${process.id}`);
      expect(events).toContain(`stop:${process.id}`);
    });
  });

  describe('Worker Request Handling', () => {
    let process: WorkerdProcess;

    beforeEach(async () => {
      const config: WorkerdConfig = {
        workers: [
          {
            name: 'request-test',
            script: `
              export default {
                async fetch(request) {
                  const url = new URL(request.url);
                  if (url.pathname === '/json') {
                    return Response.json({ ok: true });
                  }
                  if (url.pathname === '/echo') {
                    const body = await request.text();
                    return new Response(body);
                  }
                  return new Response('Hello World');
                }
              }
            `,
          },
        ],
        socket: { port: 0 },
      };

      process = await manager.spawn(config);
    });

    it('should forward requests to workerd process', async () => {
      const response = await manager.fetch(process.id, new Request('http://localhost/'));

      expect(response.status).toBe(200);
      expect(await response.text()).toBe('Hello World');
    });

    it('should handle JSON responses', async () => {
      const response = await manager.fetch(process.id, new Request('http://localhost/json'));

      expect(response.status).toBe(200);
      const json = await response.json();
      expect(json).toEqual({ ok: true });
    });

    it('should forward request body', async () => {
      const response = await manager.fetch(
        process.id,
        new Request('http://localhost/echo', {
          method: 'POST',
          body: 'test body',
        })
      );

      expect(await response.text()).toBe('test body');
    });

    it('should forward request headers', async () => {
      const config: WorkerdConfig = {
        workers: [
          {
            name: 'headers-test',
            script: `
              export default {
                async fetch(request) {
                  return new Response(request.headers.get('X-Custom-Header'));
                }
              }
            `,
          },
        ],
        socket: { port: 0 },
      };

      const proc = await manager.spawn(config);
      const response = await manager.fetch(
        proc.id,
        new Request('http://localhost/', {
          headers: { 'X-Custom-Header': 'test-value' },
        })
      );

      expect(await response.text()).toBe('test-value');
    });

    it('should handle streaming responses', async () => {
      const config: WorkerdConfig = {
        workers: [
          {
            name: 'stream-test',
            script: `
              export default {
                async fetch(request) {
                  const stream = new ReadableStream({
                    start(controller) {
                      controller.enqueue(new TextEncoder().encode('chunk1'));
                      controller.enqueue(new TextEncoder().encode('chunk2'));
                      controller.close();
                    }
                  });
                  return new Response(stream);
                }
              }
            `,
          },
        ],
        socket: { port: 0 },
      };

      const proc = await manager.spawn(config);
      const response = await manager.fetch(proc.id, new Request('http://localhost/'));

      const text = await response.text();
      expect(text).toBe('chunk1chunk2');
    });
  });

  describe('Durable Object Execution', () => {
    it('should execute Durable Object class', async () => {
      const config: WorkerdConfig = {
        workers: [
          {
            name: 'do-test',
            script: `
              export class Counter {
                constructor(state) {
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
                  const id = env.COUNTER.idFromName('test');
                  const stub = env.COUNTER.get(id);
                  return stub.fetch(request);
                }
              }
            `,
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
                uniqueKey: 'counter-key',
              },
            ],
          },
        ],
        socket: { port: 0 },
      };

      const process = await manager.spawn(config);
      const response = await manager.fetch(process.id, new Request('http://localhost/'));

      expect(response.status).toBe(200);
      expect(await response.text()).toBe('1');
    });

    it('should maintain DO state across requests', async () => {
      const config: WorkerdConfig = {
        workers: [
          {
            name: 'do-state-test',
            script: `
              export class Counter {
                constructor(state) {
                  this.state = state;
                }
                async fetch(request) {
                  const url = new URL(request.url);
                  if (url.pathname === '/inc') {
                    const count = (await this.state.storage.get('count')) || 0;
                    await this.state.storage.put('count', count + 1);
                    return new Response(String(count + 1));
                  }
                  const count = (await this.state.storage.get('count')) || 0;
                  return new Response(String(count));
                }
              }
              export default {
                async fetch(request, env) {
                  const id = env.COUNTER.idFromName('test');
                  const stub = env.COUNTER.get(id);
                  return stub.fetch(request);
                }
              }
            `,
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
                uniqueKey: 'state-counter-key',
              },
            ],
          },
        ],
        socket: { port: 0 },
      };

      const process = await manager.spawn(config);

      // Increment twice
      await manager.fetch(process.id, new Request('http://localhost/inc'));
      await manager.fetch(process.id, new Request('http://localhost/inc'));

      // Check final count
      const response = await manager.fetch(process.id, new Request('http://localhost/'));
      expect(await response.text()).toBe('2');
    });
  });

  describe('Compatibility Flags', () => {
    it('should respect compatibility date', async () => {
      const config: WorkerdConfig = {
        workers: [
          {
            name: 'compat-test',
            script: 'export default { fetch() { return new Response("OK"); } }',
            compatibilityDate: '2024-01-01',
          },
        ],
      };

      const capnp = createWorkerdConfig(config);
      expect(capnp).toContain('compatibilityDate = "2024-01-01"');
    });

    it('should include compatibility flags', async () => {
      const config: WorkerdConfig = {
        workers: [
          {
            name: 'flags-test',
            script: 'export default { fetch() { return new Response("OK"); } }',
            compatibilityFlags: ['nodejs_compat', 'streams_enable_constructors'],
          },
        ],
      };

      const capnp = createWorkerdConfig(config);
      expect(capnp).toContain('nodejs_compat');
      expect(capnp).toContain('streams_enable_constructors');
    });
  });

  describe('Service Bindings', () => {
    it('should configure service bindings between workers', async () => {
      const config: WorkerdConfig = {
        workers: [
          {
            name: 'main-worker',
            script: `
              export default {
                async fetch(request, env) {
                  const response = await env.API.fetch(request);
                  return response;
                }
              }
            `,
            bindings: [
              {
                type: 'service',
                name: 'API',
                service: 'api-worker',
              },
            ],
          },
          {
            name: 'api-worker',
            script: `
              export default {
                async fetch(request) {
                  return Response.json({ data: 'from api' });
                }
              }
            `,
          },
        ],
        socket: { port: 0 },
        entrypoint: 'main-worker',
      };

      const process = await manager.spawn(config);
      const response = await manager.fetch(process.id, new Request('http://localhost/'));

      const json = await response.json();
      expect(json.data).toBe('from api');
    });
  });

  describe('Hot Reload', () => {
    it('should support hot reloading worker code', async () => {
      const initialConfig: WorkerdConfig = {
        workers: [
          {
            name: 'hot-reload-test',
            script: 'export default { fetch() { return new Response("v1"); } }',
          },
        ],
        socket: { port: 0 },
      };

      const process = await manager.spawn(initialConfig);

      // Initial response
      let response = await manager.fetch(process.id, new Request('http://localhost/'));
      expect(await response.text()).toBe('v1');

      // Update worker code
      await manager.reload(process.id, {
        workers: [
          {
            name: 'hot-reload-test',
            script: 'export default { fetch() { return new Response("v2"); } }',
          },
        ],
      });

      // New response
      response = await manager.fetch(process.id, new Request('http://localhost/'));
      expect(await response.text()).toBe('v2');
    });

    it('should maintain DO state across reloads', async () => {
      const config: WorkerdConfig = {
        workers: [
          {
            name: 'do-reload-test',
            script: `
              export class Counter {
                constructor(state) { this.state = state; }
                async fetch(request) {
                  const count = (await this.state.storage.get('count')) || 0;
                  if (new URL(request.url).pathname === '/inc') {
                    await this.state.storage.put('count', count + 1);
                    return new Response(String(count + 1));
                  }
                  return new Response(String(count));
                }
              }
              export default {
                async fetch(request, env) {
                  const stub = env.COUNTER.get(env.COUNTER.idFromName('test'));
                  return stub.fetch(request);
                }
              }
            `,
            bindings: [
              { type: 'durableObjectNamespace', name: 'COUNTER', className: 'Counter' },
            ],
            durableObjects: [{ className: 'Counter', uniqueKey: 'reload-counter' }],
          },
        ],
        socket: { port: 0 },
      };

      const process = await manager.spawn(config);

      // Increment counter
      await manager.fetch(process.id, new Request('http://localhost/inc'));
      await manager.fetch(process.id, new Request('http://localhost/inc'));

      // Reload with same config (simulating code update)
      await manager.reload(process.id, config);

      // State should be preserved
      const response = await manager.fetch(process.id, new Request('http://localhost/'));
      expect(await response.text()).toBe('2');
    });
  });

  describe('Resource Limits', () => {
    it('should enforce CPU time limits', async () => {
      const config: WorkerdConfig = {
        workers: [
          {
            name: 'cpu-limit-test',
            script: `
              export default {
                async fetch(request) {
                  // Infinite loop to test CPU limit
                  while (true) {}
                }
              }
            `,
          },
        ],
        limits: {
          cpuMs: 50,
        },
      };

      const process = await manager.spawn(config);
      const response = await manager.fetch(process.id, new Request('http://localhost/'));

      expect(response.status).toBe(500);
    });

    it('should enforce memory limits', async () => {
      const config: WorkerdConfig = {
        workers: [
          {
            name: 'memory-limit-test',
            script: `
              export default {
                async fetch(request) {
                  const arrays = [];
                  while (true) {
                    arrays.push(new Uint8Array(1024 * 1024)); // 1MB chunks
                  }
                }
              }
            `,
          },
        ],
        limits: {
          memoryMb: 128,
        },
      };

      const process = await manager.spawn(config);
      const response = await manager.fetch(process.id, new Request('http://localhost/'));

      expect(response.status).toBe(500);
    });
  });

  describe('External Services', () => {
    it('should configure external HTTP services', () => {
      const config = createWorkerdConfig({
        workers: [
          {
            name: 'external-test',
            script: `
              export default {
                async fetch(request, env) {
                  return env.EXTERNAL.fetch('https://api.example.com/data');
                }
              }
            `,
            bindings: [
              {
                type: 'external',
                name: 'EXTERNAL',
                address: 'api.example.com',
                https: true,
              },
            ],
          },
        ],
      });

      expect(config).toContain('external');
      expect(config).toContain('api.example.com');
    });
  });
});
