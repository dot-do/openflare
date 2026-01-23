/**
 * @openflare/api - Authentication layer tests (openflare-nkj)
 *
 * Tests for CF-compatible authentication mechanisms.
 * Supports API tokens, API keys, and OAuth flows.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  createApiServer,
  createAuthMiddleware,
  verifyApiToken,
  verifyApiKey,
  generateApiToken,
  type ApiServer,
  type AuthConfig,
  type ApiToken,
  type ApiKey,
  type Permission,
} from '../src';

describe('Authentication Layer', () => {
  let server: ApiServer;

  beforeEach(() => {
    server = createApiServer({
      basePath: '/client/v4',
      auth: {
        enabled: true,
        tokenStore: 'memory', // Use in-memory store for tests
      },
    });
  });

  describe('API Token Authentication', () => {
    const validToken = 'test-api-token-abc123';

    it('should accept valid Bearer token', async () => {
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'Authorization': `Bearer ${validToken}`,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).not.toBe(401);
    });

    it('should reject missing authorization header', async () => {
      const req = new Request('http://localhost/client/v4/accounts');
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.errors[0].code).toBe(10000); // Authentication error
      expect(json.errors[0].message).toContain('Authorization');
    });

    it('should reject invalid token', async () => {
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'Authorization': 'Bearer invalid-token',
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.errors[0].code).toBe(10001); // Invalid token
    });

    it('should reject expired token', async () => {
      const expiredToken = 'expired-token-xyz';
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'Authorization': `Bearer ${expiredToken}`,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.errors[0].code).toBe(10002); // Token expired
    });

    it('should reject malformed Bearer token', async () => {
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'Authorization': 'Bearer ', // Empty token
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
    });

    it('should extract user context from token', async () => {
      const token = await generateApiToken({
        name: 'Test Token',
        userId: 'user-123',
        accountIds: ['account-456'],
        permissions: ['workers:read', 'workers:write'],
      });

      const decoded = await verifyApiToken(token);

      expect(decoded).toMatchObject({
        userId: 'user-123',
        accountIds: expect.arrayContaining(['account-456']),
        permissions: expect.arrayContaining(['workers:read', 'workers:write']),
      });
    });
  });

  describe('API Key Authentication (Legacy)', () => {
    const validEmail = 'test@example.com';
    const validApiKey = 'test-api-key-12345';

    it('should accept X-Auth-Email and X-Auth-Key headers', async () => {
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'X-Auth-Email': validEmail,
          'X-Auth-Key': validApiKey,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).not.toBe(401);
    });

    it('should reject missing X-Auth-Email', async () => {
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'X-Auth-Key': validApiKey,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.errors[0].message).toContain('X-Auth-Email');
    });

    it('should reject missing X-Auth-Key', async () => {
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'X-Auth-Email': validEmail,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
    });

    it('should reject invalid API key', async () => {
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'X-Auth-Email': validEmail,
          'X-Auth-Key': 'invalid-key',
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.errors[0].code).toBe(10003); // Invalid API key
    });

    it('should verify email matches API key', async () => {
      const result = await verifyApiKey(validEmail, validApiKey);

      expect(result).toMatchObject({
        valid: true,
        userId: expect.any(String),
        email: validEmail,
      });
    });
  });

  describe('Permission Verification', () => {
    it('should allow access to permitted resources', async () => {
      const token = await generateApiToken({
        name: 'Read Token',
        userId: 'user-123',
        accountIds: ['account-456'],
        permissions: ['workers:read'],
      });

      const req = new Request('http://localhost/client/v4/accounts/account-456/workers/scripts', {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
    });

    it('should deny access to non-permitted resources', async () => {
      const token = await generateApiToken({
        name: 'Read Only Token',
        userId: 'user-123',
        accountIds: ['account-456'],
        permissions: ['workers:read'], // Read only, no write
      });

      const req = new Request('http://localhost/client/v4/accounts/account-456/workers/scripts/test', {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ script: 'export default {}' }),
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(403);
      const json = await res.json();

      expect(json.errors[0].code).toBe(10004); // Insufficient permissions
    });

    it('should deny access to non-permitted accounts', async () => {
      const token = await generateApiToken({
        name: 'Account Scoped Token',
        userId: 'user-123',
        accountIds: ['account-456'], // Only account-456
        permissions: ['workers:read', 'workers:write'],
      });

      const req = new Request('http://localhost/client/v4/accounts/other-account/workers/scripts', {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(403);
      const json = await res.json();

      expect(json.errors[0].code).toBe(10005); // Account not authorized
    });

    it('should support wildcard permissions', async () => {
      const token = await generateApiToken({
        name: 'Admin Token',
        userId: 'user-123',
        accountIds: ['account-456'],
        permissions: ['*:*'], // Full access
      });

      const decoded = await verifyApiToken(token);
      expect(decoded.permissions).toContain('*:*');

      // Should have access to everything
      const req = new Request('http://localhost/client/v4/accounts/account-456/workers/scripts', {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` },
      });
      const res = await server.fetch(req);

      expect(res.status).not.toBe(403);
    });

    it('should support resource-specific permissions', async () => {
      const token = await generateApiToken({
        name: 'DO Admin Token',
        userId: 'user-123',
        accountIds: ['account-456'],
        permissions: [
          'durable_objects:read',
          'durable_objects:write',
          'workers:read', // Read only for workers
        ],
      });

      // Can write to DO
      const doReq = new Request(
        'http://localhost/client/v4/accounts/account-456/workers/durable_objects/namespaces',
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ name: 'test', class: 'TestDO', script: 'worker' }),
        }
      );
      const doRes = await server.fetch(doReq);
      expect(doRes.status).not.toBe(403);

      // Cannot write to workers
      const workerReq = new Request(
        'http://localhost/client/v4/accounts/account-456/workers/scripts/test',
        {
          method: 'PUT',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ script: 'export default {}' }),
        }
      );
      const workerRes = await server.fetch(workerReq);
      expect(workerRes.status).toBe(403);
    });
  });

  describe('Token Management Endpoints', () => {
    const adminToken = 'admin-token-for-token-management';

    describe('GET /user/tokens', () => {
      it('should list user API tokens', async () => {
        const req = new Request('http://localhost/client/v4/user/tokens', {
          headers: { 'Authorization': `Bearer ${adminToken}` },
        });
        const res = await server.fetch(req);

        expect(res.status).toBe(200);
        const json = await res.json();

        expect(json.success).toBe(true);
        expect(Array.isArray(json.result)).toBe(true);
      });

      it('should return token metadata without secret', async () => {
        const req = new Request('http://localhost/client/v4/user/tokens', {
          headers: { 'Authorization': `Bearer ${adminToken}` },
        });
        const res = await server.fetch(req);
        const json = await res.json();

        if (json.result.length > 0) {
          const token = json.result[0];
          expect(token).toMatchObject({
            id: expect.any(String),
            name: expect.any(String),
            status: expect.any(String),
            created_on: expect.any(String),
          });
          // Should not expose the actual token value
          expect(token).not.toHaveProperty('value');
          expect(token).not.toHaveProperty('secret');
        }
      });
    });

    describe('POST /user/tokens', () => {
      it('should create a new API token', async () => {
        const req = new Request('http://localhost/client/v4/user/tokens', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${adminToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: 'My API Token',
            policies: [
              {
                effect: 'allow',
                resources: {
                  'com.cloudflare.api.account.*': '*',
                },
                permission_groups: [
                  { id: 'workers-scripts-read' },
                  { id: 'workers-scripts-write' },
                ],
              },
            ],
          }),
        });
        const res = await server.fetch(req);

        expect(res.status).toBe(200);
        const json = await res.json();

        expect(json.success).toBe(true);
        expect(json.result).toMatchObject({
          id: expect.any(String),
          name: 'My API Token',
          value: expect.any(String), // Only returned on creation
        });
      });

      it('should validate token name', async () => {
        const req = new Request('http://localhost/client/v4/user/tokens', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${adminToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: '', // Empty name
            policies: [],
          }),
        });
        const res = await server.fetch(req);

        expect(res.status).toBe(400);
      });

      it('should support token expiration', async () => {
        const expiresOn = new Date(Date.now() + 86400000).toISOString();
        const req = new Request('http://localhost/client/v4/user/tokens', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${adminToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: 'Expiring Token',
            policies: [{ effect: 'allow', resources: { '*': '*' }, permission_groups: [] }],
            expires_on: expiresOn,
          }),
        });
        const res = await server.fetch(req);
        const json = await res.json();

        expect(json.result.expires_on).toBe(expiresOn);
      });

      it('should support IP filtering', async () => {
        const req = new Request('http://localhost/client/v4/user/tokens', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${adminToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: 'IP Restricted Token',
            policies: [{ effect: 'allow', resources: { '*': '*' }, permission_groups: [] }],
            condition: {
              request_ip: {
                in: ['192.168.1.0/24', '10.0.0.0/8'],
                not_in: ['192.168.1.100/32'],
              },
            },
          }),
        });
        const res = await server.fetch(req);
        const json = await res.json();

        expect(json.result.condition).toBeDefined();
      });
    });

    describe('GET /user/tokens/:tokenId', () => {
      it('should get specific token details', async () => {
        const tokenId = 'token-123';
        const req = new Request(`http://localhost/client/v4/user/tokens/${tokenId}`, {
          headers: { 'Authorization': `Bearer ${adminToken}` },
        });
        const res = await server.fetch(req);

        expect(res.status).toBe(200);
        const json = await res.json();

        expect(json.result.id).toBe(tokenId);
      });

      it('should return 404 for non-existent token', async () => {
        const req = new Request('http://localhost/client/v4/user/tokens/nonexistent', {
          headers: { 'Authorization': `Bearer ${adminToken}` },
        });
        const res = await server.fetch(req);

        expect(res.status).toBe(404);
      });
    });

    describe('PUT /user/tokens/:tokenId', () => {
      it('should update token', async () => {
        const tokenId = 'token-123';
        const req = new Request(`http://localhost/client/v4/user/tokens/${tokenId}`, {
          method: 'PUT',
          headers: {
            'Authorization': `Bearer ${adminToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: 'Updated Token Name',
            status: 'active',
          }),
        });
        const res = await server.fetch(req);

        expect(res.status).toBe(200);
        const json = await res.json();

        expect(json.result.name).toBe('Updated Token Name');
      });

      it('should allow disabling token', async () => {
        const tokenId = 'token-123';
        const req = new Request(`http://localhost/client/v4/user/tokens/${tokenId}`, {
          method: 'PUT',
          headers: {
            'Authorization': `Bearer ${adminToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            status: 'disabled',
          }),
        });
        const res = await server.fetch(req);
        const json = await res.json();

        expect(json.result.status).toBe('disabled');
      });
    });

    describe('DELETE /user/tokens/:tokenId', () => {
      it('should delete token', async () => {
        const tokenId = 'token-to-delete';
        const req = new Request(`http://localhost/client/v4/user/tokens/${tokenId}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${adminToken}` },
        });
        const res = await server.fetch(req);

        expect(res.status).toBe(200);
        const json = await res.json();

        expect(json.success).toBe(true);
      });
    });

    describe('POST /user/tokens/:tokenId/roll', () => {
      it('should roll (regenerate) token', async () => {
        const tokenId = 'token-123';
        const req = new Request(`http://localhost/client/v4/user/tokens/${tokenId}/roll`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${adminToken}` },
        });
        const res = await server.fetch(req);

        expect(res.status).toBe(200);
        const json = await res.json();

        // Should return new token value
        expect(json.result.value).toBeTruthy();
      });
    });

    describe('GET /user/tokens/verify', () => {
      it('should verify current token is valid', async () => {
        const req = new Request('http://localhost/client/v4/user/tokens/verify', {
          headers: { 'Authorization': `Bearer ${adminToken}` },
        });
        const res = await server.fetch(req);

        expect(res.status).toBe(200);
        const json = await res.json();

        expect(json.result).toMatchObject({
          id: expect.any(String),
          status: 'active',
        });
      });
    });
  });

  describe('Permission Groups', () => {
    it('should list available permission groups', async () => {
      const req = new Request('http://localhost/client/v4/user/tokens/permission_groups', {
        headers: { 'Authorization': `Bearer admin-token` },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(200);
      const json = await res.json();

      expect(Array.isArray(json.result)).toBe(true);
      expect(json.result.length).toBeGreaterThan(0);

      const group = json.result[0];
      expect(group).toMatchObject({
        id: expect.any(String),
        name: expect.any(String),
        scopes: expect.any(Array),
      });
    });

    it('should include workers permission groups', async () => {
      const req = new Request('http://localhost/client/v4/user/tokens/permission_groups', {
        headers: { 'Authorization': `Bearer admin-token` },
      });
      const res = await server.fetch(req);
      const json = await res.json();

      const workerGroups = json.result.filter((g: { name: string }) =>
        g.name.toLowerCase().includes('worker')
      );
      expect(workerGroups.length).toBeGreaterThan(0);
    });

    it('should include durable objects permission groups', async () => {
      const req = new Request('http://localhost/client/v4/user/tokens/permission_groups', {
        headers: { 'Authorization': `Bearer admin-token` },
      });
      const res = await server.fetch(req);
      const json = await res.json();

      const doGroups = json.result.filter((g: { name: string }) =>
        g.name.toLowerCase().includes('durable')
      );
      expect(doGroups.length).toBeGreaterThan(0);
    });
  });

  describe('Auth Middleware', () => {
    it('should create authentication middleware', () => {
      const middleware = createAuthMiddleware({
        tokenStore: 'memory',
      });

      expect(middleware).toBeDefined();
      expect(typeof middleware).toBe('function');
    });

    it('should allow custom token verification', async () => {
      const customVerify = async (token: string): Promise<ApiToken | null> => {
        if (token === 'custom-valid-token') {
          return {
            id: 'custom-token-id',
            name: 'Custom Token',
            userId: 'user-123',
            accountIds: ['*'],
            permissions: ['*:*'],
            status: 'active',
            createdOn: new Date().toISOString(),
          };
        }
        return null;
      };

      const server = createApiServer({
        basePath: '/client/v4',
        auth: {
          enabled: true,
          verifyToken: customVerify,
        },
      });

      const req = new Request('http://localhost/client/v4/accounts', {
        headers: { 'Authorization': 'Bearer custom-valid-token' },
      });
      const res = await server.fetch(req);

      expect(res.status).not.toBe(401);
    });

    it('should skip auth for public endpoints', async () => {
      const server = createApiServer({
        basePath: '/client/v4',
        auth: {
          enabled: true,
          publicPaths: ['/client/v4/ping', '/client/v4/health'],
        },
      });

      // Ping should be accessible without auth
      const pingReq = new Request('http://localhost/client/v4/ping');
      const pingRes = await server.fetch(pingReq);
      expect(pingRes.status).toBe(200);

      // Other endpoints still require auth
      const accountsReq = new Request('http://localhost/client/v4/accounts');
      const accountsRes = await server.fetch(accountsReq);
      expect(accountsRes.status).toBe(401);
    });
  });

  describe('Rate Limiting by Token', () => {
    it('should track rate limits per token', async () => {
      const token = 'rate-limited-token';
      const server = createApiServer({
        basePath: '/client/v4',
        auth: { enabled: true },
        rateLimit: {
          perToken: {
            requestsPerMinute: 2,
          },
        },
      });

      // Make requests up to limit
      for (let i = 0; i < 3; i++) {
        const req = new Request('http://localhost/client/v4/ping', {
          headers: { 'Authorization': `Bearer ${token}` },
        });
        const res = await server.fetch(req);

        if (i < 2) {
          expect(res.status).toBe(200);
        } else {
          expect(res.status).toBe(429);
        }
      }
    });

    it('should track rate limits independently per token', async () => {
      const server = createApiServer({
        basePath: '/client/v4',
        auth: { enabled: true },
        rateLimit: {
          perToken: {
            requestsPerMinute: 1,
          },
        },
      });

      // Token A uses its limit
      const reqA = new Request('http://localhost/client/v4/ping', {
        headers: { 'Authorization': 'Bearer token-a' },
      });
      await server.fetch(reqA);

      // Token B should still have its limit
      const reqB = new Request('http://localhost/client/v4/ping', {
        headers: { 'Authorization': 'Bearer token-b' },
      });
      const resB = await server.fetch(reqB);

      expect(resB.status).toBe(200);
    });
  });

  describe('Audit Logging', () => {
    it('should log authentication events', async () => {
      const auditLogs: unknown[] = [];
      const server = createApiServer({
        basePath: '/client/v4',
        auth: { enabled: true },
        audit: {
          enabled: true,
          onEvent: (event) => auditLogs.push(event),
        },
      });

      const req = new Request('http://localhost/client/v4/accounts', {
        headers: { 'Authorization': 'Bearer test-token' },
      });
      await server.fetch(req);

      expect(auditLogs.length).toBeGreaterThan(0);
      expect(auditLogs[0]).toMatchObject({
        type: 'auth',
        action: 'authenticate',
        tokenId: expect.any(String),
        timestamp: expect.any(String),
      });
    });

    it('should log failed authentication attempts', async () => {
      const auditLogs: unknown[] = [];
      const server = createApiServer({
        basePath: '/client/v4',
        auth: { enabled: true },
        audit: {
          enabled: true,
          onEvent: (event) => auditLogs.push(event),
        },
      });

      const req = new Request('http://localhost/client/v4/accounts', {
        headers: { 'Authorization': 'Bearer invalid-token' },
      });
      await server.fetch(req);

      const failedAuth = auditLogs.find(
        (log: { type?: string; success?: boolean }) => log.type === 'auth' && log.success === false
      );
      expect(failedAuth).toBeDefined();
    });
  });
});
