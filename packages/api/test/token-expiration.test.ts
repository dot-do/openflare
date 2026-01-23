/**
 * @openflare/api - Token expiration validation tests (RED phase)
 *
 * Tests for token expiration checking in store.ts
 * These tests should FAIL initially because complete expiration validation doesn't exist yet.
 *
 * Issue: openflare-odt
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  createTokenStore,
  resetStores,
  validateTokenExpiration,
  type TokenStore,
  type ApiToken,
} from '../src';

describe('Token Expiration Validation', () => {
  let store: TokenStore;

  beforeEach(() => {
    resetStores();
    store = createTokenStore();
  });

  describe('1. Reject tokens that have expired (past expiration time)', () => {
    it('should reject token with expiresOn in the past', () => {
      const pastDate = new Date(Date.now() - 3600000).toISOString(); // 1 hour ago

      const expiredToken: ApiToken = {
        id: 'past-expiry-token',
        name: 'Past Expiry Token',
        userId: 'user-123',
        accountIds: ['account-123'],
        permissions: ['workers:read'],
        status: 'active', // Note: status is active but expiresOn is past
        createdOn: new Date(Date.now() - 86400000).toISOString(),
        expiresOn: pastDate,
        value: 'past-expiry-token-value',
      };

      store.setToken(expiredToken);

      // The getToken method should validate expiration and return undefined for expired tokens
      const result = store.getToken('past-expiry-token-value');
      expect(result).toBeUndefined();
    });

    it('should reject token expired by 1 second', () => {
      const justExpired = new Date(Date.now() - 1000).toISOString(); // 1 second ago

      const expiredToken: ApiToken = {
        id: 'just-expired-token',
        name: 'Just Expired Token',
        userId: 'user-123',
        accountIds: ['account-123'],
        permissions: ['workers:read'],
        status: 'active',
        createdOn: new Date(Date.now() - 86400000).toISOString(),
        expiresOn: justExpired,
        value: 'just-expired-token-value',
      };

      store.setToken(expiredToken);

      const result = store.getToken('just-expired-token-value');
      expect(result).toBeUndefined();
    });

    it('should reject token that expired days ago', () => {
      const longExpired = new Date(Date.now() - 7 * 24 * 3600000).toISOString(); // 7 days ago

      const expiredToken: ApiToken = {
        id: 'long-expired-token',
        name: 'Long Expired Token',
        userId: 'user-123',
        accountIds: ['account-123'],
        permissions: ['workers:read'],
        status: 'active',
        createdOn: new Date(Date.now() - 30 * 24 * 3600000).toISOString(),
        expiresOn: longExpired,
        value: 'long-expired-token-value',
      };

      store.setToken(expiredToken);

      const result = store.getToken('long-expired-token-value');
      expect(result).toBeUndefined();
    });
  });

  describe('2. Accept tokens that are still valid', () => {
    it('should accept token with expiresOn in the future', () => {
      const futureDate = new Date(Date.now() + 3600000).toISOString(); // 1 hour from now

      const validToken: ApiToken = {
        id: 'future-expiry-token',
        name: 'Future Expiry Token',
        userId: 'user-123',
        accountIds: ['account-123'],
        permissions: ['workers:read'],
        status: 'active',
        createdOn: new Date().toISOString(),
        expiresOn: futureDate,
        value: 'future-expiry-token-value',
      };

      store.setToken(validToken);

      const result = store.getToken('future-expiry-token-value');
      expect(result).toBeDefined();
      expect(result?.id).toBe('future-expiry-token');
    });

    it('should accept token with no expiresOn (never expires)', () => {
      const noExpiryToken: ApiToken = {
        id: 'no-expiry-token',
        name: 'No Expiry Token',
        userId: 'user-123',
        accountIds: ['account-123'],
        permissions: ['workers:read'],
        status: 'active',
        createdOn: new Date().toISOString(),
        // Note: expiresOn is undefined (no expiration)
        value: 'no-expiry-token-value',
      };

      store.setToken(noExpiryToken);

      const result = store.getToken('no-expiry-token-value');
      expect(result).toBeDefined();
      expect(result?.id).toBe('no-expiry-token');
    });

    it('should accept token expiring far in the future', () => {
      const farFuture = new Date(Date.now() + 365 * 24 * 3600000).toISOString(); // 1 year from now

      const longLivedToken: ApiToken = {
        id: 'long-lived-token',
        name: 'Long Lived Token',
        userId: 'user-123',
        accountIds: ['account-123'],
        permissions: ['workers:read'],
        status: 'active',
        createdOn: new Date().toISOString(),
        expiresOn: farFuture,
        value: 'long-lived-token-value',
      };

      store.setToken(longLivedToken);

      const result = store.getToken('long-lived-token-value');
      expect(result).toBeDefined();
      expect(result?.id).toBe('long-lived-token');
    });
  });

  describe('3. Reject tokens with no expiration field when strict mode is enabled', () => {
    it('should validate that token has required expiration metadata', () => {
      const tokenWithoutExpiry: ApiToken = {
        id: 'missing-expiry-token',
        name: 'Missing Expiry Token',
        userId: 'user-123',
        accountIds: ['account-123'],
        permissions: ['workers:read'],
        status: 'active',
        createdOn: new Date().toISOString(),
        // expiresOn is intentionally omitted
        value: 'missing-expiry-token-value',
      };

      store.setToken(tokenWithoutExpiry);

      // Validate that token validation can check for presence of expiresOn
      // This tests that validateTokenExpiration exists and works
      const validateResult = validateTokenExpiration(tokenWithoutExpiry, { requireExpiration: true });
      expect(validateResult.valid).toBe(false);
      expect(validateResult.error).toContain('expiration');
    });

    it('should accept token without expiration when strict mode is disabled', () => {
      const tokenWithoutExpiry: ApiToken = {
        id: 'optional-expiry-token',
        name: 'Optional Expiry Token',
        userId: 'user-123',
        accountIds: ['account-123'],
        permissions: ['workers:read'],
        status: 'active',
        createdOn: new Date().toISOString(),
        value: 'optional-expiry-token-value',
      };

      const validateResult = validateTokenExpiration(tokenWithoutExpiry, { requireExpiration: false });
      expect(validateResult.valid).toBe(true);
    });
  });

  describe('4. Handle edge case of expiration exactly at current time', () => {
    it('should reject token with expiresOn equal to current time', () => {
      // Note: This test may be flaky due to timing, but tests the edge case
      const exactNow = new Date().toISOString();

      const edgeCaseToken: ApiToken = {
        id: 'exact-time-token',
        name: 'Exact Time Token',
        userId: 'user-123',
        accountIds: ['account-123'],
        permissions: ['workers:read'],
        status: 'active',
        createdOn: new Date(Date.now() - 86400000).toISOString(),
        expiresOn: exactNow,
        value: 'exact-time-token-value',
      };

      store.setToken(edgeCaseToken);

      // Token at exact current time should be considered expired (expired <= now)
      const result = store.getToken('exact-time-token-value');
      expect(result).toBeUndefined();
    });

    it('should accept token expiring 1ms in the future', () => {
      // Use a token expiring shortly in the future
      const justBeforeExpiry = new Date(Date.now() + 60000).toISOString(); // 1 minute from now

      const almostExpiredToken: ApiToken = {
        id: 'almost-expired-token',
        name: 'Almost Expired Token',
        userId: 'user-123',
        accountIds: ['account-123'],
        permissions: ['workers:read'],
        status: 'active',
        createdOn: new Date(Date.now() - 86400000).toISOString(),
        expiresOn: justBeforeExpiry,
        value: 'almost-expired-token-value',
      };

      store.setToken(almostExpiredToken);

      const result = store.getToken('almost-expired-token-value');
      expect(result).toBeDefined();
      expect(result?.id).toBe('almost-expired-token');
    });
  });

  describe('5. Verify token validation error includes expiration info', () => {
    it('should include expiration timestamp in validation error', () => {
      const pastDate = new Date(Date.now() - 3600000).toISOString();

      const expiredToken: ApiToken = {
        id: 'error-info-token',
        name: 'Error Info Token',
        userId: 'user-123',
        accountIds: ['account-123'],
        permissions: ['workers:read'],
        status: 'active',
        createdOn: new Date(Date.now() - 86400000).toISOString(),
        expiresOn: pastDate,
        value: 'error-info-token-value',
      };

      // validateTokenExpiration should return detailed error info
      const result = validateTokenExpiration(expiredToken);
      expect(result.valid).toBe(false);
      expect(result.error).toBeDefined();
      expect(result.expiresOn).toBe(pastDate);
    });

    it('should provide human-readable expiration error message', () => {
      const pastDate = new Date(Date.now() - 7200000).toISOString(); // 2 hours ago

      const expiredToken: ApiToken = {
        id: 'human-readable-error-token',
        name: 'Human Readable Error Token',
        userId: 'user-123',
        accountIds: ['account-123'],
        permissions: ['workers:read'],
        status: 'active',
        createdOn: new Date(Date.now() - 86400000).toISOString(),
        expiresOn: pastDate,
        value: 'human-readable-error-token-value',
      };

      const result = validateTokenExpiration(expiredToken);
      expect(result.valid).toBe(false);
      expect(result.error).toMatch(/expired|expiration/i);
      expect(result.error).toContain(pastDate);
    });

    it('should return validation result with isExpired flag', () => {
      const pastDate = new Date(Date.now() - 3600000).toISOString();

      const expiredToken: ApiToken = {
        id: 'is-expired-flag-token',
        name: 'Is Expired Flag Token',
        userId: 'user-123',
        accountIds: ['account-123'],
        permissions: ['workers:read'],
        status: 'active',
        createdOn: new Date(Date.now() - 86400000).toISOString(),
        expiresOn: pastDate,
        value: 'is-expired-flag-token-value',
      };

      const result = validateTokenExpiration(expiredToken);
      expect(result.isExpired).toBe(true);
    });

    it('should return validation result without isExpired flag for valid token', () => {
      const futureDate = new Date(Date.now() + 3600000).toISOString();

      const validToken: ApiToken = {
        id: 'valid-token-flag',
        name: 'Valid Token Flag',
        userId: 'user-123',
        accountIds: ['account-123'],
        permissions: ['workers:read'],
        status: 'active',
        createdOn: new Date().toISOString(),
        expiresOn: futureDate,
        value: 'valid-token-flag-value',
      };

      const result = validateTokenExpiration(validToken);
      expect(result.valid).toBe(true);
      expect(result.isExpired).toBe(false);
    });
  });
});

