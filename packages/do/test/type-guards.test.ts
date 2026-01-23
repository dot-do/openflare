/**
 * RED phase tests for reusable type guard utilities
 *
 * Issue: openflare-r6tc
 *
 * These tests verify that type guard functions properly detect and narrow
 * types for OpenFlare errors and Cloudflare Workers runtime bindings.
 *
 * This is a RED test - it should FAIL until the type guards are properly implemented.
 *
 * The type guards should be implemented in:
 * /Users/nathanclevenger/projects/openflare/packages/do/src/utils/type-guards.ts
 *
 * Type guards to implement:
 * - isOpenFlareError(value: unknown): value is DomainError
 * - isDurableObjectStub(value: unknown): value is DurableObjectStub
 * - isKVNamespace(value: unknown): value is KVNamespace
 * - isR2Bucket(value: unknown): value is R2Bucket
 * - isD1Database(value: unknown): value is D1Database
 */

import { describe, it, expect } from 'vitest';
import type {
  DurableObjectStub,
  KVNamespace,
  R2Bucket,
  D1Database,
} from '@cloudflare/workers-types';
import {
  DomainError,
  ValidationError,
  NotFoundError as DomainNotFoundError,
  UnauthorizedError,
  ErrorCode,
} from '../src/errors/index.js';

// Import the type guards
import {
  isOpenFlareError,
  isDurableObjectStub,
  isKVNamespace,
  isR2Bucket,
  isD1Database,
} from '../src/utils/type-guards.js';

describe('Type Guard Utilities (openflare-r6tc)', () => {
  describe('isOpenFlareError() type guard', () => {
    it('should return true for DomainError instances', () => {
      const error = new DomainError('Test error', ErrorCode.INTERNAL_ERROR);
      expect(isOpenFlareError(error)).toBe(true);
    });

    it('should return true for ValidationError instances', () => {
      const error = new ValidationError('Invalid input', { field: 'email' });
      expect(isOpenFlareError(error)).toBe(true);
    });

    it('should return true for NotFoundError instances', () => {
      const error = new DomainNotFoundError('Resource not found', { id: '123' });
      expect(isOpenFlareError(error)).toBe(true);
    });

    it('should return true for UnauthorizedError instances', () => {
      const error = new UnauthorizedError('Unauthorized access');
      expect(isOpenFlareError(error)).toBe(true);
    });

    it('should return false for standard Error instances', () => {
      const error = new Error('Standard error');
      expect(isOpenFlareError(error)).toBe(false);
    });

    it('should return false for TypeError instances', () => {
      const error = new TypeError('Type error');
      expect(isOpenFlareError(error)).toBe(false);
    });

    it('should return false for RangeError instances', () => {
      const error = new RangeError('Range error');
      expect(isOpenFlareError(error)).toBe(false);
    });

    it('should return false for error-like objects without DomainError properties', () => {
      const errorLike = {
        message: 'Error-like object',
        name: 'CustomError',
      };
      expect(isOpenFlareError(errorLike)).toBe(false);
    });

    it('should return false for null', () => {
      expect(isOpenFlareError(null)).toBe(false);
    });

    it('should return false for undefined', () => {
      expect(isOpenFlareError(undefined)).toBe(false);
    });

    it('should return false for primitive values', () => {
      expect(isOpenFlareError('error string')).toBe(false);
      expect(isOpenFlareError(42)).toBe(false);
      expect(isOpenFlareError(true)).toBe(false);
    });

    it('should return false for plain objects', () => {
      const obj = { code: 'SOME_CODE', message: 'Some message' };
      expect(isOpenFlareError(obj)).toBe(false);
    });

    it('should narrow type correctly in if blocks', () => {
      const value: unknown = new ValidationError('Test');

      if (isOpenFlareError(value)) {
        // TypeScript should know value is DomainError here
        expect(value.code).toBeDefined();
        expect(value.message).toBeDefined();
        expect(typeof value.toApiError).toBe('function');
        expect(typeof value.toApiErrorWithStatus).toBe('function');
      } else {
        expect.fail('Type guard should have returned true');
      }
    });

    it('should work with unknown input types', () => {
      const unknownValues: unknown[] = [
        new DomainError('Test', ErrorCode.INTERNAL_ERROR),
        new Error('Standard'),
        'string',
        null,
        undefined,
        { message: 'object' },
      ];

      const openFlareErrors = unknownValues.filter(isOpenFlareError);
      expect(openFlareErrors).toHaveLength(1);
      expect(openFlareErrors[0]).toBeInstanceOf(DomainError);
    });
  });

  describe('isDurableObjectStub() type guard', () => {
    it('should return true for objects with DurableObjectStub interface', () => {
      const stub = {
        id: {
          toString: () => 'test-id',
          equals: (other: unknown) => false,
          name: 'test-name',
        },
        fetch: async (input: RequestInfo, init?: RequestInit) => new Response(),
      };

      expect(isDurableObjectStub(stub)).toBe(true);
    });

    it('should return false for objects missing id property', () => {
      const notStub = {
        fetch: async (input: RequestInfo) => new Response(),
      };

      expect(isDurableObjectStub(notStub)).toBe(false);
    });

    it('should return false for objects missing fetch method', () => {
      const notStub = {
        id: {
          toString: () => 'test-id',
          equals: (other: unknown) => false,
        },
      };

      expect(isDurableObjectStub(notStub)).toBe(false);
    });

    it('should return false for null', () => {
      expect(isDurableObjectStub(null)).toBe(false);
    });

    it('should return false for undefined', () => {
      expect(isDurableObjectStub(undefined)).toBe(false);
    });

    it('should return false for primitive values', () => {
      expect(isDurableObjectStub('stub')).toBe(false);
      expect(isDurableObjectStub(42)).toBe(false);
      expect(isDurableObjectStub(true)).toBe(false);
    });

    it('should narrow type correctly in if blocks', () => {
      const value: unknown = {
        id: {
          toString: () => 'test-id',
          equals: (other: unknown) => false,
          name: 'test-name',
        },
        fetch: async (input: RequestInfo) => new Response(),
      };

      if (isDurableObjectStub(value)) {
        // TypeScript should know value is DurableObjectStub here
        expect(value.id).toBeDefined();
        expect(typeof value.fetch).toBe('function');
      } else {
        expect.fail('Type guard should have returned true');
      }
    });
  });

  describe('isKVNamespace() type guard', () => {
    it('should return true for objects with KVNamespace interface', () => {
      const kv = {
        get: async (key: string) => 'value',
        put: async (key: string, value: string | ArrayBuffer | ReadableStream) => {},
        delete: async (key: string) => {},
        list: async (options?: unknown) => ({ keys: [], list_complete: true, cursor: '' }),
      };

      expect(isKVNamespace(kv)).toBe(true);
    });

    it('should return false for objects missing get method', () => {
      const notKV = {
        put: async (key: string, value: string) => {},
        delete: async (key: string) => {},
        list: async () => ({ keys: [], list_complete: true }),
      };

      expect(isKVNamespace(notKV)).toBe(false);
    });

    it('should return false for objects missing put method', () => {
      const notKV = {
        get: async (key: string) => 'value',
        delete: async (key: string) => {},
        list: async () => ({ keys: [], list_complete: true }),
      };

      expect(isKVNamespace(notKV)).toBe(false);
    });

    it('should return false for null', () => {
      expect(isKVNamespace(null)).toBe(false);
    });

    it('should return false for undefined', () => {
      expect(isKVNamespace(undefined)).toBe(false);
    });

    it('should return false for primitive values', () => {
      expect(isKVNamespace('kv')).toBe(false);
      expect(isKVNamespace(42)).toBe(false);
      expect(isKVNamespace(true)).toBe(false);
    });

    it('should narrow type correctly in if blocks', () => {
      const value: unknown = {
        get: async (key: string) => 'value',
        put: async (key: string, value: string | ArrayBuffer | ReadableStream) => {},
        delete: async (key: string) => {},
        list: async () => ({ keys: [], list_complete: true, cursor: '' }),
      };

      if (isKVNamespace(value)) {
        // TypeScript should know value is KVNamespace here
        expect(typeof value.get).toBe('function');
        expect(typeof value.put).toBe('function');
        expect(typeof value.delete).toBe('function');
        expect(typeof value.list).toBe('function');
      } else {
        expect.fail('Type guard should have returned true');
      }
    });
  });

  describe('isR2Bucket() type guard', () => {
    it('should return true for objects with R2Bucket interface', () => {
      const r2 = {
        get: async (key: string) => null,
        put: async (key: string, value: ReadableStream | ArrayBuffer | string) => ({
          key: 'test',
          version: 'v1',
          size: 100,
          etag: 'etag',
          httpEtag: 'httpEtag',
          checksums: {},
          uploaded: new Date(),
        }),
        delete: async (keys: string | string[]) => {},
        list: async (options?: unknown) => ({
          objects: [],
          truncated: false,
          delimitedPrefixes: [],
        }),
        head: async (key: string) => null,
      };

      expect(isR2Bucket(r2)).toBe(true);
    });

    it('should return false for objects missing head method', () => {
      const notR2 = {
        get: async (key: string) => null,
        put: async (key: string, value: unknown) => ({}),
        delete: async (keys: string | string[]) => {},
        list: async () => ({ objects: [], truncated: false }),
      };

      expect(isR2Bucket(notR2)).toBe(false);
    });

    it('should return false for objects with only some R2 methods', () => {
      const notR2 = {
        get: async (key: string) => 'value',
        put: async (key: string, value: string) => {},
      };

      expect(isR2Bucket(notR2)).toBe(false);
    });

    it('should return false for null', () => {
      expect(isR2Bucket(null)).toBe(false);
    });

    it('should return false for undefined', () => {
      expect(isR2Bucket(undefined)).toBe(false);
    });

    it('should return false for primitive values', () => {
      expect(isR2Bucket('r2')).toBe(false);
      expect(isR2Bucket(42)).toBe(false);
      expect(isR2Bucket(true)).toBe(false);
    });

    it('should narrow type correctly in if blocks', () => {
      const value: unknown = {
        get: async (key: string) => null,
        put: async (key: string, value: ReadableStream | ArrayBuffer | string) => ({
          key: 'test',
          version: 'v1',
          size: 100,
          etag: 'etag',
          httpEtag: 'httpEtag',
          checksums: {},
          uploaded: new Date(),
        }),
        delete: async (keys: string | string[]) => {},
        list: async () => ({ objects: [], truncated: false, delimitedPrefixes: [] }),
        head: async (key: string) => null,
      };

      if (isR2Bucket(value)) {
        // TypeScript should know value is R2Bucket here
        expect(typeof value.get).toBe('function');
        expect(typeof value.put).toBe('function');
        expect(typeof value.delete).toBe('function');
        expect(typeof value.list).toBe('function');
        expect(typeof value.head).toBe('function');
      } else {
        expect.fail('Type guard should have returned true');
      }
    });
  });

  describe('isD1Database() type guard', () => {
    it('should return true for objects with D1Database interface', () => {
      const d1 = {
        prepare: (query: string) => ({
          bind: (...values: unknown[]) => ({}),
          first: async (colName?: string) => null,
          run: async () => ({ success: true, meta: {} }),
          all: async () => ({ results: [], success: true, meta: {} }),
          raw: async () => [],
        }),
        dump: async () => new ArrayBuffer(0),
        batch: async (statements: unknown[]) => [],
        exec: async (query: string) => ({ count: 0, duration: 0 }),
      };

      expect(isD1Database(d1)).toBe(true);
    });

    it('should return false for objects missing prepare method', () => {
      const notD1 = {
        dump: async () => new ArrayBuffer(0),
        batch: async (statements: unknown[]) => [],
        exec: async (query: string) => ({ count: 0, duration: 0 }),
      };

      expect(isD1Database(notD1)).toBe(false);
    });

    it('should return false for objects missing exec method', () => {
      const notD1 = {
        prepare: (query: string) => ({}),
        dump: async () => new ArrayBuffer(0),
        batch: async (statements: unknown[]) => [],
      };

      expect(isD1Database(notD1)).toBe(false);
    });

    it('should return false for null', () => {
      expect(isD1Database(null)).toBe(false);
    });

    it('should return false for undefined', () => {
      expect(isD1Database(undefined)).toBe(false);
    });

    it('should return false for primitive values', () => {
      expect(isD1Database('d1')).toBe(false);
      expect(isD1Database(42)).toBe(false);
      expect(isD1Database(true)).toBe(false);
    });

    it('should narrow type correctly in if blocks', () => {
      const value: unknown = {
        prepare: (query: string) => ({
          bind: (...values: unknown[]) => ({}),
          first: async () => null,
          run: async () => ({ success: true, meta: {} }),
          all: async () => ({ results: [], success: true, meta: {} }),
          raw: async () => [],
        }),
        dump: async () => new ArrayBuffer(0),
        batch: async (statements: unknown[]) => [],
        exec: async (query: string) => ({ count: 0, duration: 0 }),
      };

      if (isD1Database(value)) {
        // TypeScript should know value is D1Database here
        expect(typeof value.prepare).toBe('function');
        expect(typeof value.dump).toBe('function');
        expect(typeof value.batch).toBe('function');
        expect(typeof value.exec).toBe('function');
      } else {
        expect.fail('Type guard should have returned true');
      }
    });
  });

  describe('Type guard integration tests', () => {
    it('should correctly distinguish between different types', () => {
      const domainError = new ValidationError('Test validation error');
      const standardError = new Error('Standard error');
      const kvLike = {
        get: async (key: string) => 'value',
        put: async (key: string, value: string) => {},
        delete: async (key: string) => {},
        list: async () => ({ keys: [], list_complete: true, cursor: '' }),
      };
      const notKV = { get: 'not a function' };

      expect(isOpenFlareError(domainError)).toBe(true);
      expect(isOpenFlareError(standardError)).toBe(false);
      expect(isOpenFlareError(kvLike)).toBe(false);

      expect(isKVNamespace(kvLike)).toBe(true);
      expect(isKVNamespace(domainError)).toBe(false);
      expect(isKVNamespace(notKV)).toBe(false);
    });

    it('should handle arrays of mixed types', () => {
      const values: unknown[] = [
        new DomainError('Error', ErrorCode.INTERNAL_ERROR),
        { get: async () => {}, put: async () => {}, delete: async () => {}, list: async () => ({}) },
        new Error('Standard'),
        null,
        undefined,
        'string',
        42,
      ];

      const errors = values.filter(isOpenFlareError);
      const kvNamespaces = values.filter(isKVNamespace);

      expect(errors).toHaveLength(1);
      expect(kvNamespaces).toHaveLength(1);
    });

    it('should work with try-catch error handling', () => {
      function throwsError(): void {
        throw new ValidationError('Validation failed', { field: 'email' });
      }

      try {
        throwsError();
        expect.fail('Should have thrown an error');
      } catch (error) {
        if (isOpenFlareError(error)) {
          expect(error.code).toBe(ErrorCode.VALIDATION_ERROR);
          expect(error.details).toEqual({ field: 'email' });
        } else {
          expect.fail('Error should be an OpenFlare error');
        }
      }
    });

    it('should work with optional chaining on unknown values', () => {
      const values: unknown[] = [
        new DomainError('Test', ErrorCode.INTERNAL_ERROR),
        { code: 'FAKE_CODE', message: 'Fake' },
        null,
        undefined,
      ];

      for (const value of values) {
        if (isOpenFlareError(value)) {
          // Safe to access DomainError properties
          expect(value.code).toBeDefined();
          expect(value.message).toBeDefined();
          expect(value.toApiError()).toBeDefined();
        }
      }
    });
  });

  describe('Edge cases and boundary conditions', () => {
    it('should handle objects with prototype chain manipulation', () => {
      class CustomError extends Error {
        code = 'CUSTOM_CODE';
      }

      const customError = new CustomError('Custom error');
      expect(isOpenFlareError(customError)).toBe(false);
    });

    it('should handle frozen objects', () => {
      const frozenKV = Object.freeze({
        get: async (key: string) => 'value',
        put: async (key: string, value: string) => {},
        delete: async (key: string) => {},
        list: async () => ({ keys: [], list_complete: true, cursor: '' }),
      });

      expect(isKVNamespace(frozenKV)).toBe(true);
    });

    it('should handle objects with symbol properties', () => {
      const sym = Symbol('test');
      const objWithSymbol = {
        [sym]: 'symbol value',
        get: async (key: string) => 'value',
        put: async (key: string, value: string) => {},
        delete: async (key: string) => {},
        list: async () => ({ keys: [], list_complete: true, cursor: '' }),
      };

      expect(isKVNamespace(objWithSymbol)).toBe(true);
    });

    it('should handle Proxy objects', () => {
      const kvTarget = {
        get: async (key: string) => 'value',
        put: async (key: string, value: string) => {},
        delete: async (key: string) => {},
        list: async () => ({ keys: [], list_complete: true, cursor: '' }),
      };

      const kvProxy = new Proxy(kvTarget, {});
      expect(isKVNamespace(kvProxy)).toBe(true);
    });

    it('should handle objects with non-function properties matching method names', () => {
      const fakeKV = {
        get: 'not a function',
        put: 'not a function',
        delete: 'not a function',
        list: 'not a function',
      };

      expect(isKVNamespace(fakeKV)).toBe(false);
    });

    it('should handle circular references in objects', () => {
      const circular: Record<string, unknown> = {
        get: async (key: string) => 'value',
        put: async (key: string, value: string) => {},
        delete: async (key: string) => {},
        list: async () => ({ keys: [], list_complete: true, cursor: '' }),
      };
      circular.self = circular;

      // Should still detect as KV namespace despite circular reference
      expect(isKVNamespace(circular)).toBe(true);
    });
  });
});
