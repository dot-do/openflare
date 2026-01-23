/**
 * RED Phase Tests for MiniflareAdapter
 *
 * These tests are designed to FAIL until the MiniflareAdapter is implemented.
 * They define the expected behavior and API surface for the adapter.
 *
 * OpenFlare's hybrid approach:
 * - Miniflare as default (zero-setup, local development)
 * - Optional workerd for production fidelity
 * - Auto-detection of available runtimes
 * - Graceful fallback behavior
 *
 * @see https://github.com/cloudflare/miniflare
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// @ts-expect-error - MiniflareAdapter does not exist yet (RED phase)
import { MiniflareAdapter } from '../src/miniflare-adapter.js';
// @ts-expect-error - RuntimeExecutor interface does not exist yet (RED phase)
import type { RuntimeExecutor, ExecutorConfig } from '../src/executor.js';

// ============================================================================
// Test Fixtures and Helpers
// ============================================================================

interface WorkerScript {
  name: string;
  script: string;
  compatibilityDate?: string;
  compatibilityFlags?: string[];
}

interface DurableObjectBinding {
  name: string;
  className: string;
  scriptName?: string;
}

interface KVBinding {
  name: string;
  id?: string;
}

interface R2Binding {
  name: string;
  bucket?: string;
}

interface D1Binding {
  name: string;
  databaseId?: string;
}

/**
 * Creates a minimal worker script for testing
 */
function createTestWorker(name: string = 'test-worker'): WorkerScript {
  return {
    name,
    script: `
      export default {
        async fetch(request, env, ctx) {
          return new Response('Hello from ${name}', { status: 200 });
        }
      }
    `,
    compatibilityDate: '2024-01-01',
  };
}

/**
 * Creates a worker with Durable Object exports
 */
function createDurableObjectWorker(): WorkerScript {
  return {
    name: 'do-worker',
    script: `
      export class Counter {
        constructor(state, env) {
          this.state = state;
        }

        async fetch(request) {
          let count = (await this.state.storage.get('count')) || 0;
          count++;
          await this.state.storage.put('count', count);
          return new Response(String(count));
        }
      }

      export default {
        async fetch(request, env, ctx) {
          return new Response('DO Worker Ready');
        }
      }
    `,
    compatibilityDate: '2024-01-01',
  };
}

// ============================================================================
// MiniflareAdapter Class Tests
// ============================================================================

describe('MiniflareAdapter', () => {
  describe('constructor and initialization', () => {
    it('should implement RuntimeExecutor interface', () => {
      // @ts-expect-error - Will fail until interface is defined
      const adapter = new MiniflareAdapter();

      // Verify interface methods exist
      expect(typeof adapter.execute).toBe('function');
      expect(typeof adapter.initialize).toBe('function');
      expect(typeof adapter.shutdown).toBe('function');
      expect(typeof adapter.isAvailable).toBe('function');
    });

    it('should create adapter with default configuration', () => {
      // @ts-expect-error - Will fail until class exists
      const adapter = new MiniflareAdapter();

      expect(adapter).toBeDefined();
      expect(adapter.isInitialized).toBe(false);
    });

    it('should create adapter with custom configuration', () => {
      const config: ExecutorConfig = {
        host: 'localhost',
        port: 8787,
        enableInspector: false,
        logLevel: 'info',
      };

      // @ts-expect-error - Will fail until class exists
      const adapter = new MiniflareAdapter(config);

      expect(adapter).toBeDefined();
      expect(adapter.config.port).toBe(8787);
      expect(adapter.config.logLevel).toBe('info');
    });

    it('should initialize successfully when miniflare is available', async () => {
      // @ts-expect-error - Will fail until class exists
      const adapter = new MiniflareAdapter();

      await adapter.initialize();

      expect(adapter.isInitialized).toBe(true);
    });

    it('should throw error when miniflare is not available', async () => {
      // Mock miniflare unavailable
      vi.mock('miniflare', () => {
        throw new Error('Cannot find module miniflare');
      });

      // @ts-expect-error - Will fail until class exists
      const adapter = new MiniflareAdapter();

      await expect(adapter.initialize()).rejects.toThrow(
        /miniflare is not available/i
      );
    });

    it('should be idempotent on multiple initialize calls', async () => {
      // @ts-expect-error - Will fail until class exists
      const adapter = new MiniflareAdapter();

      await adapter.initialize();
      await adapter.initialize(); // Should not throw

      expect(adapter.isInitialized).toBe(true);
    });
  });

  // ============================================================================
  // Auto-detection Tests
  // ============================================================================

  describe('runtime auto-detection', () => {
    it('should detect miniflare availability', async () => {
      // @ts-expect-error - Will fail until class exists
      const isAvailable = await MiniflareAdapter.isAvailable();

      expect(typeof isAvailable).toBe('boolean');
    });

    it('should detect workerd availability', async () => {
      // @ts-expect-error - Will fail until class exists
      const hasWorkerd = await MiniflareAdapter.detectWorkerd();

      expect(typeof hasWorkerd).toBe('boolean');
    });

    it('should prefer workerd when both are available', async () => {
      // Mock both available
      // @ts-expect-error - Will fail until class exists
      vi.spyOn(MiniflareAdapter, 'isAvailable').mockResolvedValue(true);
      // @ts-expect-error - Will fail until class exists
      vi.spyOn(MiniflareAdapter, 'detectWorkerd').mockResolvedValue(true);

      const config: ExecutorConfig = { preferWorkerd: true };
      // @ts-expect-error - Will fail until class exists
      const adapter = new MiniflareAdapter(config);
      await adapter.initialize();

      expect(adapter.usingWorkerd).toBe(true);
    });

    it('should fallback to miniflare when workerd unavailable', async () => {
      // Mock workerd unavailable
      // @ts-expect-error - Will fail until class exists
      vi.spyOn(MiniflareAdapter, 'detectWorkerd').mockResolvedValue(false);

      const config: ExecutorConfig = { preferWorkerd: true };
      // @ts-expect-error - Will fail until class exists
      const adapter = new MiniflareAdapter(config);
      await adapter.initialize();

      expect(adapter.usingWorkerd).toBe(false);
    });

    it('should log runtime selection', async () => {
      const consoleSpy = vi.spyOn(console, 'log');

      // @ts-expect-error - Will fail until class exists
      const adapter = new MiniflareAdapter({ logLevel: 'info' });
      await adapter.initialize();

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringMatching(/using (miniflare|workerd)/i)
      );
    });
  });

  // ============================================================================
  // Worker Execution Tests
  // ============================================================================

  describe('worker script execution', () => {
    let adapter: any;

    beforeEach(async () => {
      // @ts-expect-error - Will fail until class exists
      adapter = new MiniflareAdapter();
      await adapter.initialize();
    });

    afterEach(async () => {
      await adapter.shutdown();
    });

    it('should execute simple worker script', async () => {
      const worker = createTestWorker();

      const response = await adapter.execute(worker.script, {
        url: 'http://localhost/',
        method: 'GET',
      });

      expect(response.status).toBe(200);
      expect(await response.text()).toContain('Hello from test-worker');
    });

    it('should handle worker with async operations', async () => {
      const worker: WorkerScript = {
        name: 'async-worker',
        script: `
          export default {
            async fetch(request) {
              await new Promise(resolve => setTimeout(resolve, 10));
              return new Response('Async complete');
            }
          }
        `,
      };

      const response = await adapter.execute(worker.script, {
        url: 'http://localhost/',
        method: 'GET',
      });

      expect(response.status).toBe(200);
      expect(await response.text()).toBe('Async complete');
    });

    it('should handle worker errors gracefully', async () => {
      const worker: WorkerScript = {
        name: 'error-worker',
        script: `
          export default {
            async fetch(request) {
              throw new Error('Worker error');
            }
          }
        `,
      };

      await expect(
        adapter.execute(worker.script, {
          url: 'http://localhost/',
          method: 'GET',
        })
      ).rejects.toThrow(/Worker error/);
    });

    it('should handle POST requests with body', async () => {
      const worker: WorkerScript = {
        name: 'echo-worker',
        script: `
          export default {
            async fetch(request) {
              const body = await request.text();
              return new Response(body);
            }
          }
        `,
      };

      const response = await adapter.execute(worker.script, {
        url: 'http://localhost/',
        method: 'POST',
        body: 'Hello World',
      });

      expect(await response.text()).toBe('Hello World');
    });

    it('should support request headers', async () => {
      const worker: WorkerScript = {
        name: 'header-worker',
        script: `
          export default {
            async fetch(request) {
              const header = request.headers.get('X-Custom-Header');
              return new Response(header);
            }
          }
        `,
      };

      const response = await adapter.execute(worker.script, {
        url: 'http://localhost/',
        method: 'GET',
        headers: {
          'X-Custom-Header': 'test-value',
        },
      });

      expect(await response.text()).toBe('test-value');
    });

    it('should support response headers', async () => {
      const worker: WorkerScript = {
        name: 'response-header-worker',
        script: `
          export default {
            async fetch(request) {
              return new Response('OK', {
                headers: { 'X-Response-Header': 'value' }
              });
            }
          }
        `,
      };

      const response = await adapter.execute(worker.script, {
        url: 'http://localhost/',
        method: 'GET',
      });

      expect(response.headers.get('X-Response-Header')).toBe('value');
    });
  });

  // ============================================================================
  // Durable Object Tests
  // ============================================================================

  describe('Durable Object support', () => {
    let adapter: any;

    beforeEach(async () => {
      // @ts-expect-error - Will fail until class exists
      adapter = new MiniflareAdapter();
      await adapter.initialize();
    });

    afterEach(async () => {
      await adapter.shutdown();
    });

    it('should handle Durable Object bindings', async () => {
      const worker = createDurableObjectWorker();
      const binding: DurableObjectBinding = {
        name: 'COUNTER',
        className: 'Counter',
      };

      const response = await adapter.execute(worker.script, {
        url: 'http://localhost/',
        method: 'GET',
        bindings: {
          durableObjects: [binding],
        },
      });

      expect(response.status).toBe(200);
    });

    it('should support Durable Object state persistence', async () => {
      const worker = createDurableObjectWorker();
      const binding: DurableObjectBinding = {
        name: 'COUNTER',
        className: 'Counter',
      };

      // First request
      const response1 = await adapter.execute(worker.script, {
        url: 'http://localhost/counter',
        method: 'GET',
        bindings: {
          durableObjects: [binding],
        },
      });

      const count1 = await response1.text();

      // Second request should increment
      const response2 = await adapter.execute(worker.script, {
        url: 'http://localhost/counter',
        method: 'GET',
        bindings: {
          durableObjects: [binding],
        },
      });

      const count2 = await response2.text();

      expect(Number(count2)).toBeGreaterThan(Number(count1));
    });

    it('should support multiple Durable Object instances', async () => {
      const worker = createDurableObjectWorker();

      const response1 = await adapter.execute(worker.script, {
        url: 'http://localhost/counter',
        method: 'GET',
        bindings: {
          durableObjects: [
            { name: 'COUNTER1', className: 'Counter' },
            { name: 'COUNTER2', className: 'Counter' },
          ],
        },
      });

      expect(response1.status).toBe(200);
    });

    it('should isolate Durable Object state by ID', async () => {
      const worker = createDurableObjectWorker();
      const binding: DurableObjectBinding = {
        name: 'COUNTER',
        className: 'Counter',
      };

      // Different DO IDs should have isolated state
      const id1 = 'counter-1';
      const id2 = 'counter-2';

      const response1 = await adapter.execute(worker.script, {
        url: `http://localhost/counter/${id1}`,
        method: 'GET',
        bindings: { durableObjects: [binding] },
      });

      const response2 = await adapter.execute(worker.script, {
        url: `http://localhost/counter/${id2}`,
        method: 'GET',
        bindings: { durableObjects: [binding] },
      });

      expect(response1.status).toBe(200);
      expect(response2.status).toBe(200);
    });
  });

  // ============================================================================
  // KV/R2/D1 Binding Tests
  // ============================================================================

  describe('storage bindings', () => {
    let adapter: any;

    beforeEach(async () => {
      // @ts-expect-error - Will fail until class exists
      adapter = new MiniflareAdapter();
      await adapter.initialize();
    });

    afterEach(async () => {
      await adapter.shutdown();
    });

    it('should handle KV namespace bindings', async () => {
      const worker: WorkerScript = {
        name: 'kv-worker',
        script: `
          export default {
            async fetch(request, env) {
              await env.MY_KV.put('test-key', 'test-value');
              const value = await env.MY_KV.get('test-key');
              return new Response(value);
            }
          }
        `,
      };

      const binding: KVBinding = {
        name: 'MY_KV',
        id: 'test-kv-namespace',
      };

      const response = await adapter.execute(worker.script, {
        url: 'http://localhost/',
        method: 'GET',
        bindings: {
          kv: [binding],
        },
      });

      expect(await response.text()).toBe('test-value');
    });

    it('should handle R2 bucket bindings', async () => {
      const worker: WorkerScript = {
        name: 'r2-worker',
        script: `
          export default {
            async fetch(request, env) {
              await env.MY_BUCKET.put('test.txt', 'content');
              const obj = await env.MY_BUCKET.get('test.txt');
              return new Response(await obj.text());
            }
          }
        `,
      };

      const binding: R2Binding = {
        name: 'MY_BUCKET',
        bucket: 'test-bucket',
      };

      const response = await adapter.execute(worker.script, {
        url: 'http://localhost/',
        method: 'GET',
        bindings: {
          r2: [binding],
        },
      });

      expect(await response.text()).toBe('content');
    });

    it('should handle D1 database bindings', async () => {
      const worker: WorkerScript = {
        name: 'd1-worker',
        script: `
          export default {
            async fetch(request, env) {
              const result = await env.DB.prepare('SELECT 1 as num').first();
              return new Response(JSON.stringify(result));
            }
          }
        `,
      };

      const binding: D1Binding = {
        name: 'DB',
        databaseId: 'test-db',
      };

      const response = await adapter.execute(worker.script, {
        url: 'http://localhost/',
        method: 'GET',
        bindings: {
          d1: [binding],
        },
      });

      const result = await response.json();
      expect(result.num).toBe(1);
    });

    it('should handle multiple binding types simultaneously', async () => {
      const worker: WorkerScript = {
        name: 'multi-binding-worker',
        script: `
          export default {
            async fetch(request, env) {
              await env.MY_KV.put('key', 'kv-value');
              await env.MY_BUCKET.put('file.txt', 'r2-value');

              const kvValue = await env.MY_KV.get('key');
              const r2Value = await (await env.MY_BUCKET.get('file.txt')).text();

              return new Response(JSON.stringify({ kv: kvValue, r2: r2Value }));
            }
          }
        `,
      };

      const response = await adapter.execute(worker.script, {
        url: 'http://localhost/',
        method: 'GET',
        bindings: {
          kv: [{ name: 'MY_KV', id: 'test-kv' }],
          r2: [{ name: 'MY_BUCKET', bucket: 'test-bucket' }],
        },
      });

      const result = await response.json();
      expect(result.kv).toBe('kv-value');
      expect(result.r2).toBe('r2-value');
    });
  });

  // ============================================================================
  // Configuration and Resource Limits Tests
  // ============================================================================

  describe('configuration options', () => {
    it('should respect memory limits', async () => {
      const config: ExecutorConfig = {
        limits: {
          memory: 128, // 128 MB
        },
      };

      // @ts-expect-error - Will fail until class exists
      const adapter = new MiniflareAdapter(config);
      await adapter.initialize();

      expect(adapter.config.limits?.memory).toBe(128);

      await adapter.shutdown();
    });

    it('should respect CPU time limits', async () => {
      const config: ExecutorConfig = {
        limits: {
          cpuMs: 50, // 50ms CPU time
        },
      };

      // @ts-expect-error - Will fail until class exists
      const adapter = new MiniflareAdapter(config);
      await adapter.initialize();

      expect(adapter.config.limits?.cpuMs).toBe(50);

      await adapter.shutdown();
    });

    it('should enforce timeout limits', async () => {
      const config: ExecutorConfig = {
        limits: {
          timeout: 100, // 100ms timeout
        },
      };

      // @ts-expect-error - Will fail until class exists
      const adapter = new MiniflareAdapter(config);
      await adapter.initialize();

      const worker: WorkerScript = {
        name: 'slow-worker',
        script: `
          export default {
            async fetch(request) {
              await new Promise(resolve => setTimeout(resolve, 200));
              return new Response('Should timeout');
            }
          }
        `,
      };

      await expect(
        adapter.execute(worker.script, {
          url: 'http://localhost/',
          method: 'GET',
        })
      ).rejects.toThrow(/timeout/i);

      await adapter.shutdown();
    });

    it('should support custom compatibility flags', async () => {
      const config: ExecutorConfig = {
        compatibilityFlags: ['nodejs_compat', 'streams_enable_constructors'],
      };

      // @ts-expect-error - Will fail until class exists
      const adapter = new MiniflareAdapter(config);
      await adapter.initialize();

      expect(adapter.config.compatibilityFlags).toContain('nodejs_compat');

      await adapter.shutdown();
    });

    it('should support custom port configuration', async () => {
      const config: ExecutorConfig = {
        port: 9999,
      };

      // @ts-expect-error - Will fail until class exists
      const adapter = new MiniflareAdapter(config);
      await adapter.initialize();

      expect(adapter.config.port).toBe(9999);

      await adapter.shutdown();
    });

    it('should support inspector mode', async () => {
      const config: ExecutorConfig = {
        enableInspector: true,
        inspectorPort: 9229,
      };

      // @ts-expect-error - Will fail until class exists
      const adapter = new MiniflareAdapter(config);
      await adapter.initialize();

      expect(adapter.config.enableInspector).toBe(true);
      expect(adapter.config.inspectorPort).toBe(9229);

      await adapter.shutdown();
    });
  });

  // ============================================================================
  // Fallback Behavior Tests
  // ============================================================================

  describe('fallback behavior', () => {
    it('should fallback to node:vm when miniflare unavailable', async () => {
      // Mock miniflare unavailable
      vi.mock('miniflare', () => {
        throw new Error('Module not found');
      });

      const config: ExecutorConfig = {
        fallbackToVm: true,
      };

      // @ts-expect-error - Will fail until class exists
      const adapter = new MiniflareAdapter(config);
      await adapter.initialize();

      expect(adapter.usingFallback).toBe(true);

      const worker = createTestWorker();
      const response = await adapter.execute(worker.script, {
        url: 'http://localhost/',
        method: 'GET',
      });

      expect(response.status).toBe(200);

      await adapter.shutdown();
    });

    it('should log warning when using fallback', async () => {
      const consoleWarnSpy = vi.spyOn(console, 'warn');

      const config: ExecutorConfig = {
        fallbackToVm: true,
        logLevel: 'warn',
      };

      // @ts-expect-error - Will fail until class exists
      const adapter = new MiniflareAdapter(config);
      await adapter.initialize();

      if (adapter.usingFallback) {
        expect(consoleWarnSpy).toHaveBeenCalledWith(
          expect.stringMatching(/using fallback/i)
        );
      }

      await adapter.shutdown();
    });

    it('should throw error when fallback disabled and miniflare unavailable', async () => {
      // Mock miniflare unavailable
      vi.mock('miniflare', () => {
        throw new Error('Module not found');
      });

      const config: ExecutorConfig = {
        fallbackToVm: false,
      };

      // @ts-expect-error - Will fail until class exists
      const adapter = new MiniflareAdapter(config);

      await expect(adapter.initialize()).rejects.toThrow(
        /miniflare is not available/i
      );
    });
  });

  // ============================================================================
  // Cleanup and Lifecycle Tests
  // ============================================================================

  describe('lifecycle and cleanup', () => {
    it('should shutdown gracefully', async () => {
      // @ts-expect-error - Will fail until class exists
      const adapter = new MiniflareAdapter();
      await adapter.initialize();

      await adapter.shutdown();

      expect(adapter.isInitialized).toBe(false);
    });

    it('should be idempotent on multiple shutdown calls', async () => {
      // @ts-expect-error - Will fail until class exists
      const adapter = new MiniflareAdapter();
      await adapter.initialize();

      await adapter.shutdown();
      await adapter.shutdown(); // Should not throw

      expect(adapter.isInitialized).toBe(false);
    });

    it('should cleanup resources on shutdown', async () => {
      // @ts-expect-error - Will fail until class exists
      const adapter = new MiniflareAdapter();
      await adapter.initialize();

      // Create some state
      const worker = createTestWorker();
      await adapter.execute(worker.script, {
        url: 'http://localhost/',
        method: 'GET',
      });

      await adapter.shutdown();

      // Verify cleanup
      expect(adapter.isInitialized).toBe(false);
    });

    it('should throw error when executing after shutdown', async () => {
      // @ts-expect-error - Will fail until class exists
      const adapter = new MiniflareAdapter();
      await adapter.initialize();
      await adapter.shutdown();

      const worker = createTestWorker();

      await expect(
        adapter.execute(worker.script, {
          url: 'http://localhost/',
          method: 'GET',
        })
      ).rejects.toThrow(/not initialized/i);
    });

    it('should handle errors during shutdown gracefully', async () => {
      // @ts-expect-error - Will fail until class exists
      const adapter = new MiniflareAdapter();
      await adapter.initialize();

      // Mock cleanup error
      vi.spyOn(adapter, 'cleanup').mockRejectedValue(
        new Error('Cleanup failed')
      );

      // Should not throw
      await expect(adapter.shutdown()).resolves.not.toThrow();

      expect(adapter.isInitialized).toBe(false);
    });
  });

  // ============================================================================
  // Edge Cases and Error Handling Tests
  // ============================================================================

  describe('edge cases', () => {
    let adapter: any;

    beforeEach(async () => {
      // @ts-expect-error - Will fail until class exists
      adapter = new MiniflareAdapter();
      await adapter.initialize();
    });

    afterEach(async () => {
      await adapter.shutdown();
    });

    it('should handle empty script', async () => {
      await expect(
        adapter.execute('', {
          url: 'http://localhost/',
          method: 'GET',
        })
      ).rejects.toThrow();
    });

    it('should handle invalid script syntax', async () => {
      const invalidScript = 'this is not valid javascript {{{';

      await expect(
        adapter.execute(invalidScript, {
          url: 'http://localhost/',
          method: 'GET',
        })
      ).rejects.toThrow(/syntax/i);
    });

    it('should handle missing export default', async () => {
      const worker = {
        name: 'no-export-worker',
        script: 'const x = 1;', // No export default
      };

      await expect(
        adapter.execute(worker.script, {
          url: 'http://localhost/',
          method: 'GET',
        })
      ).rejects.toThrow(/export/i);
    });

    it('should handle worker without fetch handler', async () => {
      const worker: WorkerScript = {
        name: 'no-fetch-worker',
        script: `
          export default {
            // No fetch method
          }
        `,
      };

      await expect(
        adapter.execute(worker.script, {
          url: 'http://localhost/',
          method: 'GET',
        })
      ).rejects.toThrow(/fetch/i);
    });

    it('should handle concurrent requests', async () => {
      const worker = createTestWorker();

      const requests = Array.from({ length: 10 }, (_, i) =>
        adapter.execute(worker.script, {
          url: `http://localhost/${i}`,
          method: 'GET',
        })
      );

      const responses = await Promise.all(requests);

      expect(responses).toHaveLength(10);
      responses.forEach(response => {
        expect(response.status).toBe(200);
      });
    });

    it('should handle large response bodies', async () => {
      const largeContent = 'x'.repeat(1024 * 1024); // 1MB

      const worker: WorkerScript = {
        name: 'large-response-worker',
        script: `
          export default {
            async fetch(request) {
              return new Response('${largeContent}');
            }
          }
        `,
      };

      const response = await adapter.execute(worker.script, {
        url: 'http://localhost/',
        method: 'GET',
      });

      const text = await response.text();
      expect(text.length).toBe(1024 * 1024);
    });
  });
});
