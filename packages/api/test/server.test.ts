/**
 * @openflare/api - Server scaffold tests (openflare-ba2)
 *
 * Tests for the Hono-based Cloudflare API server scaffold.
 * These tests verify the core API structure matches CF's client/v4 API format.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { createApiServer, type ApiServer, type ApiConfig } from '../src';

describe('API Server Scaffold', () => {
  let server: ApiServer;

  beforeEach(() => {
    server = createApiServer({
      basePath: '/client/v4',
    });
  });

  describe('createApiServer', () => {
    it('should create a Hono-based API server', () => {
      expect(server).toBeDefined();
      expect(server.app).toBeDefined();
      expect(typeof server.fetch).toBe('function');
    });

    it('should accept configuration options', () => {
      const configuredServer = createApiServer({
        basePath: '/client/v4',
        enableCors: true,
        rateLimitPerMinute: 1000,
      });
      expect(configuredServer).toBeDefined();
    });

    it('should support custom middleware registration', () => {
      server.use(async (c, next) => {
        c.set('custom', 'value');
        await next();
      });
      expect(server.middleware.length).toBeGreaterThan(0);
    });
  });

  describe('API Response Format', () => {
    it('should return CF-style success response', async () => {
      const req = new Request('http://localhost/client/v4/ping');
      const res = await server.fetch(req);
      const json = await res.json();

      expect(json).toMatchObject({
        success: true,
        errors: [],
        messages: [],
        result: expect.any(Object),
      });
    });

    it('should return CF-style error response on failure', async () => {
      const req = new Request('http://localhost/client/v4/nonexistent');
      const res = await server.fetch(req);
      const json = await res.json();

      expect(json).toMatchObject({
        success: false,
        errors: expect.arrayContaining([
          expect.objectContaining({
            code: expect.any(Number),
            message: expect.any(String),
          }),
        ]),
      });
    });

    it('should include pagination in list responses', async () => {
      const req = new Request('http://localhost/client/v4/accounts/test-account/workers/scripts');
      const res = await server.fetch(req);
      const json = await res.json();

      expect(json.result_info).toMatchObject({
        page: expect.any(Number),
        per_page: expect.any(Number),
        total_count: expect.any(Number),
        total_pages: expect.any(Number),
      });
    });
  });

  describe('Health and Status Endpoints', () => {
    it('should respond to /ping endpoint', async () => {
      const req = new Request('http://localhost/client/v4/ping');
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.result).toMatchObject({
        status: 'ok',
      });
    });

    it('should respond to /health endpoint', async () => {
      const req = new Request('http://localhost/client/v4/health');
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.result).toMatchObject({
        healthy: true,
        services: expect.any(Object),
      });
    });

    it('should expose /version endpoint', async () => {
      const req = new Request('http://localhost/client/v4/version');
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.result).toMatchObject({
        version: expect.any(String),
        build: expect.any(String),
      });
    });
  });

  describe('Request Validation', () => {
    it('should validate JSON body format', async () => {
      const req = new Request('http://localhost/client/v4/accounts/test/workers/scripts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: 'invalid json{',
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.errors[0].code).toBe(6003); // Invalid JSON
    });

    it('should validate Content-Type header', async () => {
      const req = new Request('http://localhost/client/v4/accounts/test/workers/scripts', {
        method: 'POST',
        body: JSON.stringify({ name: 'test' }),
        // Missing Content-Type
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(415);
    });

    it('should validate required path parameters', async () => {
      const req = new Request('http://localhost/client/v4/accounts//workers/scripts');
      const res = await server.fetch(req);

      expect(res.status).toBe(400);
    });
  });

  describe('Error Handling', () => {
    it('should handle internal errors gracefully', async () => {
      // Simulate internal error
      const errorServer = createApiServer({
        basePath: '/client/v4',
        onError: () => { throw new Error('Internal error'); },
      });

      const req = new Request('http://localhost/client/v4/trigger-error');
      const res = await errorServer.fetch(req);

      expect(res.status).toBe(500);
      const json = await res.json();
      expect(json.success).toBe(false);
      expect(json.errors[0].code).toBe(10000);
    });

    it('should include request ID in error responses', async () => {
      const req = new Request('http://localhost/client/v4/nonexistent');
      const res = await server.fetch(req);

      expect(res.headers.get('CF-Ray')).toBeTruthy();
    });

    it('should log errors with context', async () => {
      const errors: Error[] = [];
      const loggingServer = createApiServer({
        basePath: '/client/v4',
        logger: {
          error: (err: Error) => errors.push(err),
        },
      });

      const req = new Request('http://localhost/client/v4/cause-error');
      await loggingServer.fetch(req);

      // Error should be logged
      expect(errors.length).toBeGreaterThan(0);
    });
  });

  describe('CORS Support', () => {
    it('should handle preflight OPTIONS requests', async () => {
      const server = createApiServer({
        basePath: '/client/v4',
        enableCors: true,
      });

      const req = new Request('http://localhost/client/v4/accounts/test/workers/scripts', {
        method: 'OPTIONS',
        headers: {
          'Origin': 'http://example.com',
          'Access-Control-Request-Method': 'POST',
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(204);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBeTruthy();
      expect(res.headers.get('Access-Control-Allow-Methods')).toContain('POST');
    });

    it('should include CORS headers in responses', async () => {
      const server = createApiServer({
        basePath: '/client/v4',
        enableCors: true,
        corsOrigins: ['http://example.com'],
      });

      const req = new Request('http://localhost/client/v4/ping', {
        headers: { 'Origin': 'http://example.com' },
      });
      const res = await server.fetch(req);

      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('http://example.com');
    });
  });

  describe('Rate Limiting', () => {
    it('should enforce rate limits', async () => {
      const server = createApiServer({
        basePath: '/client/v4',
        rateLimitPerMinute: 2,
      });

      // Make requests up to the limit
      for (let i = 0; i < 3; i++) {
        const res = await server.fetch(new Request('http://localhost/client/v4/ping'));
        if (i < 2) {
          expect(res.status).toBe(200);
        } else {
          expect(res.status).toBe(429);
        }
      }
    });

    it('should include rate limit headers', async () => {
      const server = createApiServer({
        basePath: '/client/v4',
        rateLimitPerMinute: 1000,
      });

      const res = await server.fetch(new Request('http://localhost/client/v4/ping'));

      expect(res.headers.get('X-RateLimit-Limit')).toBe('1000');
      expect(res.headers.get('X-RateLimit-Remaining')).toBeTruthy();
    });
  });

  describe('Account Routes', () => {
    it('should expose accounts base route', async () => {
      const req = new Request('http://localhost/client/v4/accounts');
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
    });

    it('should get specific account', async () => {
      const req = new Request('http://localhost/client/v4/accounts/test-account-id');
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.result).toMatchObject({
        id: 'test-account-id',
        name: expect.any(String),
      });
    });
  });
});
