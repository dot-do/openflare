/**
 * @openflare/api - API Key Validation Tests (openflare-svi)
 *
 * RED phase tests for API key validation in api-key.ts
 * These tests define the validation requirements that should be implemented.
 *
 * Test cases:
 * 1. Reject API keys shorter than 20 characters
 * 2. Reject API keys with invalid format (non-alphanumeric)
 * 3. Reject empty API keys
 * 4. Accept valid API keys (format: alphanumeric, 32+ chars)
 * 5. Validate X-Auth-Email header format
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  createApiServer,
  type ApiServer,
} from '../src';

describe('API Key Validation', () => {
  let server: ApiServer;

  beforeEach(() => {
    server = createApiServer({
      basePath: '/client/v4',
      auth: {
        enabled: true,
        tokenStore: 'memory',
      },
    });
  });

  describe('API Key Length Validation', () => {
    const validEmail = 'test@example.com';

    it('should reject API keys shorter than 20 characters', async () => {
      const shortKey = 'abc123def456'; // 12 characters
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'X-Auth-Email': validEmail,
          'X-Auth-Key': shortKey,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.errors[0].code).toBe(10003); // INVALID_API_KEY
      expect(json.errors[0].message).toMatch(/too short|minimum.*20|invalid.*length/i);
    });

    it('should reject API keys with exactly 19 characters (boundary)', async () => {
      const key19chars = 'abcdefghij123456789'; // 19 characters
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'X-Auth-Email': validEmail,
          'X-Auth-Key': key19chars,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.errors[0].code).toBe(10003);
    });

    it('should accept API keys with exactly 20 characters (minimum)', async () => {
      // This test verifies minimum length is accepted (format validation separate)
      const key20chars = 'abcdefghij1234567890'; // 20 characters
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'X-Auth-Email': validEmail,
          'X-Auth-Key': key20chars,
        },
      });
      const res = await server.fetch(req);

      // Should not fail due to length validation (may fail auth but not validation)
      const json = await res.json();
      if (!json.success) {
        // If it fails, it should NOT be due to length validation
        expect(json.errors[0].message).not.toMatch(/too short|minimum.*20|invalid.*length/i);
      }
    });
  });

  describe('API Key Format Validation', () => {
    const validEmail = 'test@example.com';

    it('should reject API keys with special characters', async () => {
      const keyWithSpecialChars = 'abc123def456!@#$%^&*()_+=';
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'X-Auth-Email': validEmail,
          'X-Auth-Key': keyWithSpecialChars,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.errors[0].code).toBe(10003);
      expect(json.errors[0].message).toMatch(/invalid.*format|alphanumeric|invalid.*characters/i);
    });

    it('should reject API keys with spaces', async () => {
      const keyWithSpaces = 'abc123 def456 ghi789 jkl012';
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'X-Auth-Email': validEmail,
          'X-Auth-Key': keyWithSpaces,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.errors[0].code).toBe(10003);
      expect(json.errors[0].message).toMatch(/invalid.*format|alphanumeric|invalid.*characters/i);
    });

    it('should reject API keys with unicode characters', async () => {
      const keyWithUnicode = 'abc123def456ghi789jkl012mno\u00e9\u00e8';
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'X-Auth-Email': validEmail,
          'X-Auth-Key': keyWithUnicode,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.errors[0].code).toBe(10003);
    });

    it('should accept API keys with alphanumeric characters only', async () => {
      // Valid format: alphanumeric, 32+ chars
      const validKey = 'abcdefghijklmnopqrstuvwxyz123456';
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'X-Auth-Email': validEmail,
          'X-Auth-Key': validKey,
        },
      });
      const res = await server.fetch(req);
      const json = await res.json();

      // Should pass format validation (may still fail auth lookup)
      if (!json.success) {
        // If auth fails, it should be because the key doesn't exist, not format
        expect(json.errors[0].message).not.toMatch(/invalid.*format|alphanumeric|invalid.*characters/i);
      }
    });
  });

  describe('Empty API Key Validation', () => {
    const validEmail = 'test@example.com';

    it('should reject empty API key', async () => {
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'X-Auth-Email': validEmail,
          'X-Auth-Key': '',
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.errors[0].message).toMatch(/empty|required|missing/i);
    });

    it('should reject whitespace-only API key', async () => {
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'X-Auth-Email': validEmail,
          'X-Auth-Key': '   ',
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.success).toBe(false);
    });
  });

  describe('Valid API Key Acceptance', () => {
    it('should accept valid API key format (32+ alphanumeric characters)', async () => {
      // This is the expected valid format for Cloudflare API keys
      const validKey = 'abcdef1234567890abcdef1234567890ab'; // 34 chars
      const validEmail = 'test@example.com';

      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'X-Auth-Email': validEmail,
          'X-Auth-Key': validKey,
        },
      });
      const res = await server.fetch(req);
      const json = await res.json();

      // Format validation should pass (auth may fail if key not registered)
      if (!json.success) {
        // Should fail auth lookup, not format validation
        expect(json.errors[0].message).not.toMatch(/format|length|characters/i);
      }
    });

    it('should accept valid API key with mixed case alphanumeric', async () => {
      const validKey = 'AbCdEf1234567890GhIjKl0987654321MnOp';
      const validEmail = 'valid@domain.com';

      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'X-Auth-Email': validEmail,
          'X-Auth-Key': validKey,
        },
      });
      const res = await server.fetch(req);
      const json = await res.json();

      // Should pass format validation
      if (!json.success) {
        expect(json.errors[0].message).not.toMatch(/format|length|characters/i);
      }
    });
  });

  describe('X-Auth-Email Header Validation', () => {
    const validKey = 'abcdef1234567890abcdef1234567890ab';

    it('should reject invalid email format (missing @)', async () => {
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'X-Auth-Email': 'invalidemail.com',
          'X-Auth-Key': validKey,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.errors[0].message).toMatch(/invalid.*email|email.*format/i);
    });

    it('should reject invalid email format (missing domain)', async () => {
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'X-Auth-Email': 'user@',
          'X-Auth-Key': validKey,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.errors[0].message).toMatch(/invalid.*email|email.*format/i);
    });

    it('should reject invalid email format (missing local part)', async () => {
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'X-Auth-Email': '@domain.com',
          'X-Auth-Key': validKey,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.errors[0].message).toMatch(/invalid.*email|email.*format/i);
    });

    it('should reject empty email', async () => {
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'X-Auth-Email': '',
          'X-Auth-Key': validKey,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.success).toBe(false);
    });

    it('should accept valid email format', async () => {
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'X-Auth-Email': 'user@example.com',
          'X-Auth-Key': validKey,
        },
      });
      const res = await server.fetch(req);
      const json = await res.json();

      // Email format validation should pass
      if (!json.success) {
        expect(json.errors[0].message).not.toMatch(/invalid.*email|email.*format/i);
      }
    });

    it('should accept email with subdomain', async () => {
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'X-Auth-Email': 'user@mail.example.com',
          'X-Auth-Key': validKey,
        },
      });
      const res = await server.fetch(req);
      const json = await res.json();

      // Email format validation should pass
      if (!json.success) {
        expect(json.errors[0].message).not.toMatch(/invalid.*email|email.*format/i);
      }
    });

    it('should accept email with plus addressing', async () => {
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'X-Auth-Email': 'user+tag@example.com',
          'X-Auth-Key': validKey,
        },
      });
      const res = await server.fetch(req);
      const json = await res.json();

      // Email format validation should pass
      if (!json.success) {
        expect(json.errors[0].message).not.toMatch(/invalid.*email|email.*format/i);
      }
    });
  });
});
