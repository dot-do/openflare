/**
 * @openflare/api - Bearer Token Validation Tests (openflare-rf6)
 *
 * Tests for bearer token validation in bearer-token.ts
 * These tests verify the validation requirements for Bearer tokens.
 *
 * Test cases:
 * 1. Reject tokens shorter than 10 characters
 * 2. Reject tokens longer than 256 characters
 * 3. Reject tokens with invalid format (non-alphanumeric except underscore)
 * 4. Reject empty tokens
 * 5. Accept valid tokens (format: alphanumeric + underscore)
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  createApiServer,
  type ApiServer,
} from '../src';

describe('Bearer Token Validation', () => {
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

  describe('Token Length Validation', () => {
    it('should reject tokens shorter than 10 characters', async () => {
      const shortToken = 'abc123'; // 6 characters
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'Authorization': `Bearer ${shortToken}`,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.errors[0].code).toBe(10001); // INVALID_TOKEN
      expect(json.errors[0].message).toMatch(/too short|minimum.*10|invalid.*length/i);
    });

    it('should reject tokens with exactly 9 characters (boundary)', async () => {
      const token9chars = 'abc123def'; // 9 characters
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'Authorization': `Bearer ${token9chars}`,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.errors[0].code).toBe(10001);
    });

    it('should accept tokens with exactly 10 characters (minimum)', async () => {
      const token10chars = 'abc123def0'; // 10 characters
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'Authorization': `Bearer ${token10chars}`,
        },
      });
      const res = await server.fetch(req);

      // Should not fail due to length validation (may fail auth but not validation)
      const json = await res.json();
      if (!json.success) {
        // If it fails, it should NOT be due to length validation
        expect(json.errors[0].message).not.toMatch(/too short|minimum.*10|invalid.*length/i);
      }
    });

    it('should reject tokens longer than 256 characters', async () => {
      const longToken = 'a'.repeat(257); // 257 characters
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'Authorization': `Bearer ${longToken}`,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.errors[0].code).toBe(10001);
      expect(json.errors[0].message).toMatch(/too long|maximum.*256/i);
    });

    it('should accept tokens with exactly 256 characters (maximum)', async () => {
      const token256chars = 'a'.repeat(256); // 256 characters
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'Authorization': `Bearer ${token256chars}`,
        },
      });
      const res = await server.fetch(req);
      const json = await res.json();

      // Should not fail due to length validation
      if (!json.success) {
        expect(json.errors[0].message).not.toMatch(/too long|maximum.*256/i);
      }
    });
  });

  describe('Token Format Validation', () => {
    it('should reject tokens with special characters', async () => {
      const tokenWithSpecialChars = 'abc123def456!@#$%^&*()';
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'Authorization': `Bearer ${tokenWithSpecialChars}`,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.errors[0].code).toBe(10001);
      expect(json.errors[0].message).toMatch(/invalid.*format|alphanumeric|invalid.*characters/i);
    });

    it('should reject tokens with spaces', async () => {
      const tokenWithSpaces = 'abc123 def456 ghi789';
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'Authorization': `Bearer ${tokenWithSpaces}`,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.errors[0].code).toBe(10001);
    });

    it('should reject tokens with unicode characters', async () => {
      const tokenWithUnicode = 'abc123def456ghi\u00e9\u00e8';
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'Authorization': `Bearer ${tokenWithUnicode}`,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.errors[0].code).toBe(10001);
    });

    it('should accept tokens with underscores (valid format)', async () => {
      const tokenWithUnderscores = 'of_abc123def456_xyz';
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'Authorization': `Bearer ${tokenWithUnderscores}`,
        },
      });
      const res = await server.fetch(req);
      const json = await res.json();

      // Should pass format validation (may still fail auth lookup)
      if (!json.success) {
        // If auth fails, it should be because the token doesn't exist, not format
        expect(json.errors[0].message).not.toMatch(/invalid.*format|alphanumeric|invalid.*characters/i);
      }
    });

    it('should accept tokens with alphanumeric characters only', async () => {
      const validToken = 'abcdefghijklmnopqrstuvwxyz123456';
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'Authorization': `Bearer ${validToken}`,
        },
      });
      const res = await server.fetch(req);
      const json = await res.json();

      // Should pass format validation
      if (!json.success) {
        expect(json.errors[0].message).not.toMatch(/invalid.*format|alphanumeric|invalid.*characters/i);
      }
    });

    it('should accept tokens with mixed case alphanumeric', async () => {
      const validToken = 'AbCdEf1234567890GhIjKl';
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'Authorization': `Bearer ${validToken}`,
        },
      });
      const res = await server.fetch(req);
      const json = await res.json();

      // Should pass format validation
      if (!json.success) {
        expect(json.errors[0].message).not.toMatch(/invalid.*format|alphanumeric|invalid.*characters/i);
      }
    });
  });

  describe('Empty Token Validation', () => {
    it('should reject empty token', async () => {
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'Authorization': 'Bearer ',
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.errors[0].message).toMatch(/empty|required|missing/i);
    });

    it('should reject whitespace-only token', async () => {
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'Authorization': 'Bearer    ',
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.success).toBe(false);
    });
  });

  describe('Valid Token Format Acceptance', () => {
    it('should accept valid OpenFlare token format (of_ prefix)', async () => {
      const validToken = 'of_abcdefghijklmnopqrstuvwxyz123456';
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'Authorization': `Bearer ${validToken}`,
        },
      });
      const res = await server.fetch(req);
      const json = await res.json();

      // Format validation should pass (auth may fail if token not registered)
      if (!json.success) {
        // Should fail auth lookup, not format validation
        expect(json.errors[0].message).not.toMatch(/format|length|characters/i);
      }
    });

    it('should accept typical Cloudflare-style token', async () => {
      // Cloudflare tokens are typically 40 chars alphanumeric
      const cfStyleToken = 'abcdef1234567890abcdef1234567890abcdefgh';
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'Authorization': `Bearer ${cfStyleToken}`,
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

  describe('Edge Cases', () => {
    it('should handle token with only underscores (min length)', async () => {
      const underscoreToken = '__________'; // 10 underscores
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'Authorization': `Bearer ${underscoreToken}`,
        },
      });
      const res = await server.fetch(req);
      const json = await res.json();

      // Format should be valid (underscores allowed)
      if (!json.success) {
        expect(json.errors[0].message).not.toMatch(/invalid.*format/i);
      }
    });

    it('should handle numeric-only token', async () => {
      const numericToken = '1234567890123456';
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'Authorization': `Bearer ${numericToken}`,
        },
      });
      const res = await server.fetch(req);
      const json = await res.json();

      // Format should be valid (numbers allowed)
      if (!json.success) {
        expect(json.errors[0].message).not.toMatch(/invalid.*format/i);
      }
    });

    it('should reject token with hyphen (not allowed)', async () => {
      const tokenWithHyphen = 'abc-123-def-456';
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'Authorization': `Bearer ${tokenWithHyphen}`,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.errors[0].code).toBe(10001);
    });

    it('should reject token with period (not allowed)', async () => {
      const tokenWithPeriod = 'abc.123.def.456';
      const req = new Request('http://localhost/client/v4/accounts', {
        headers: {
          'Authorization': `Bearer ${tokenWithPeriod}`,
        },
      });
      const res = await server.fetch(req);

      expect(res.status).toBe(401);
      const json = await res.json();

      expect(json.success).toBe(false);
      expect(json.errors[0].code).toBe(10001);
    });
  });
});
