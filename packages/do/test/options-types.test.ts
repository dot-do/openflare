/**
 * Type-level tests for DurableObject options parameters
 *
 * Issue: openflare-6bw
 *
 * These tests verify that options parameters in DoSQLStorage have proper
 * interface types (DurableObjectGetOptions, DurableObjectPutOptions, etc.)
 * instead of being typed as `unknown` or `any`.
 *
 * This is a RED test - it should FAIL until the types are properly implemented.
 *
 * The test works by:
 * 1. Reading the dosql-backend.ts source file
 * 2. Parsing method signatures to extract options parameter types
 * 3. Failing if `unknown` is found instead of proper Cloudflare types
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  DurableObjectGetOptions,
  DurableObjectPutOptions,
  DurableObjectSetAlarmOptions,
  DurableObjectGetAlarmOptions,
} from '@cloudflare/workers-types';
import { DoSQLStorage } from '../src/state/dosql-backend.js';

// Get the directory of this test file
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Path to the source file we're testing
const SOURCE_FILE_PATH = join(__dirname, '../src/state/dosql-backend.ts');

/**
 * Parse the source file and extract method signature information
 */
function parseSourceFile(): string {
  return readFileSync(SOURCE_FILE_PATH, 'utf-8');
}

/**
 * Extract the options parameter type from a method signature in the source code.
 *
 * This function looks for patterns like:
 * - `async get<T = unknown>(key: string, options: unknown):`
 * - `async put<T>(key: string, value: T, options: unknown):`
 * - `async deleteAll(_options?: unknown):`
 *
 * And extracts the type of the options parameter.
 */
function extractOptionsType(
  sourceCode: string,
  methodName: string,
  expectedPattern: RegExp
): { found: boolean; type: string; line: string } {
  const lines = sourceCode.split('\n');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Look for method signatures with options parameter
    if (line.includes(`async ${methodName}`) || line.includes(` ${methodName}(`)) {
      const match = line.match(expectedPattern);
      if (match) {
        const optionsType = match[1];
        return {
          found: true,
          type: optionsType,
          line: line.trim(),
        };
      }
    }
  }

  return { found: false, type: '', line: '' };
}

describe('DurableObject options parameters type safety (openflare-6bw)', () => {
  let sourceCode: string;

  beforeAll(() => {
    sourceCode = parseSourceFile();
  });

  /**
   * Test that get() options parameter is typed as DurableObjectGetOptions
   *
   * Expected signature:
   *   async get<T = unknown>(key: string, options: DurableObjectGetOptions): Promise<T | undefined>;
   *   async get<T = unknown>(keys: string[], options: DurableObjectGetOptions): Promise<Map<string, T>>;
   *
   * Current (incorrect) signature:
   *   async get<T = unknown>(key: string, options: unknown): Promise<T | undefined>;
   *   async get<T = unknown>(keys: string[], options: unknown): Promise<Map<string, T>>;
   */
  it('should have get() options typed as DurableObjectGetOptions, not unknown', () => {
    // Pattern to match: options: <TYPE>)
    const pattern = /options:\s*([\w]+)\s*\)/;
    const result = extractOptionsType(sourceCode, 'get', pattern);

    expect(result.found).toBe(true);

    // This assertion will FAIL because the current type is 'unknown'
    // When fixed, it should be 'DurableObjectGetOptions'
    expect(result.type).not.toBe('unknown');
    expect(result.type).toBe('DurableObjectGetOptions');
  });

  /**
   * Test that put() options parameter is typed as DurableObjectPutOptions
   *
   * Expected signature:
   *   async put<T>(key: string, value: T, options: DurableObjectPutOptions): Promise<void>;
   *   async put<T>(entries: Map<string, T>, options: DurableObjectPutOptions): Promise<void>;
   *
   * Current (incorrect) signature:
   *   async put<T>(key: string, value: T, options: unknown): Promise<void>;
   *   async put<T>(entries: Map<string, T>, options: unknown): Promise<void>;
   */
  it('should have put() options typed as DurableObjectPutOptions, not unknown', () => {
    const pattern = /options:\s*([\w]+)\s*\)/;
    const result = extractOptionsType(sourceCode, 'put', pattern);

    expect(result.found).toBe(true);
    expect(result.type).not.toBe('unknown');
    expect(result.type).toBe('DurableObjectPutOptions');
  });

  /**
   * Test that delete() options parameter is typed as DurableObjectPutOptions
   *
   * Expected signature:
   *   async delete(key: string, options: DurableObjectPutOptions): Promise<boolean>;
   *   async delete(keys: string[], options: DurableObjectPutOptions): Promise<number>;
   *
   * Current (incorrect) signature:
   *   async delete(key: string, options: unknown): Promise<boolean>;
   *   async delete(keys: string[], options: unknown): Promise<number>;
   */
  it('should have delete() options typed as DurableObjectPutOptions, not unknown', () => {
    const pattern = /options:\s*([\w]+)\s*\)/;
    const result = extractOptionsType(sourceCode, 'delete', pattern);

    expect(result.found).toBe(true);
    expect(result.type).not.toBe('unknown');
    expect(result.type).toBe('DurableObjectPutOptions');
  });

  /**
   * Test that deleteAll() options parameter is typed as DurableObjectPutOptions
   *
   * Expected signature:
   *   async deleteAll(options?: DurableObjectPutOptions): Promise<void>;
   *
   * Current (incorrect) signature:
   *   async deleteAll(_options?: unknown): Promise<void>;
   */
  it('should have deleteAll() options typed as DurableObjectPutOptions, not unknown', () => {
    // Pattern to match: _options?: <TYPE>) or options?: <TYPE>)
    const pattern = /_?options\?:\s*([\w]+)\s*\)/;
    const result = extractOptionsType(sourceCode, 'deleteAll', pattern);

    expect(result.found).toBe(true);
    expect(result.type).not.toBe('unknown');
    expect(result.type).toBe('DurableObjectPutOptions');
  });

  /**
   * Test that getAlarm() options parameter is typed as DurableObjectGetAlarmOptions
   *
   * Expected signature:
   *   async getAlarm(options?: DurableObjectGetAlarmOptions): Promise<number | null>;
   *
   * Current (incorrect) signature:
   *   async getAlarm(_options?: unknown): Promise<number | null>;
   */
  it('should have getAlarm() options typed as DurableObjectGetAlarmOptions, not unknown', () => {
    const pattern = /_?options\?:\s*([\w]+)\s*\)/;
    const result = extractOptionsType(sourceCode, 'getAlarm', pattern);

    expect(result.found).toBe(true);
    expect(result.type).not.toBe('unknown');
    expect(result.type).toBe('DurableObjectGetAlarmOptions');
  });

  /**
   * Test that setAlarm() options parameter is typed as DurableObjectSetAlarmOptions
   *
   * Expected signature:
   *   async setAlarm(scheduledTime: number | Date, options?: DurableObjectSetAlarmOptions): Promise<void>;
   *
   * Current (incorrect) signature:
   *   async setAlarm(scheduledTime: number | Date, _options?: unknown): Promise<void>;
   */
  it('should have setAlarm() options typed as DurableObjectSetAlarmOptions, not unknown', () => {
    const pattern = /_?options\?:\s*([\w]+)\s*\)/;
    const result = extractOptionsType(sourceCode, 'setAlarm', pattern);

    expect(result.found).toBe(true);
    expect(result.type).not.toBe('unknown');
    expect(result.type).toBe('DurableObjectSetAlarmOptions');
  });

  /**
   * Test that deleteAlarm() options parameter is typed as DurableObjectSetAlarmOptions
   *
   * Expected signature:
   *   async deleteAlarm(options?: DurableObjectSetAlarmOptions): Promise<void>;
   *
   * Current (incorrect) signature:
   *   async deleteAlarm(_options?: unknown): Promise<void>;
   */
  it('should have deleteAlarm() options typed as DurableObjectSetAlarmOptions, not unknown', () => {
    const pattern = /_?options\?:\s*([\w]+)\s*\)/;
    const result = extractOptionsType(sourceCode, 'deleteAlarm', pattern);

    expect(result.found).toBe(true);
    expect(result.type).not.toBe('unknown');
    expect(result.type).toBe('DurableObjectSetAlarmOptions');
  });

  /**
   * Test that transaction() options parameter is typed properly
   *
   * Expected signature:
   *   async transaction<T>(options: DurableObjectTransactionOptions, closure: (txn: DoSQLTransaction) => Promise<T>): Promise<T>;
   *
   * Current (incorrect) signature:
   *   async transaction<T>(options: unknown, closure: (txn: DoSQLTransaction) => Promise<T>): Promise<T>;
   */
  it('should have transaction() options typed properly, not unknown', () => {
    // For transaction, we need to find the overload that takes options as first param
    const pattern = /options:\s*([\w]+)\s*,/;
    const result = extractOptionsType(sourceCode, 'transaction', pattern);

    expect(result.found).toBe(true);
    expect(result.type).not.toBe('unknown');
    // Transaction options could be DurableObjectTransactionOptions or similar
  });

  /**
   * Verify that the storage instance can be created (sanity check)
   */
  it('should be able to create DoSQLStorage instance', () => {
    const storage = new DoSQLStorage({ id: 'test' });
    expect(storage).toBeInstanceOf(DoSQLStorage);
  });

  /**
   * Document what the correct types should be (for reference)
   */
  it('should document the expected Cloudflare type interfaces', () => {
    // These types are from @cloudflare/workers-types
    const getOptions: DurableObjectGetOptions = {
      allowConcurrency: true,
      noCache: false,
    };

    const putOptions: DurableObjectPutOptions = {
      allowConcurrency: true,
      allowUnconfirmed: false,
      noCache: true,
    };

    const setAlarmOptions: DurableObjectSetAlarmOptions = {
      allowConcurrency: true,
      allowUnconfirmed: false,
    };

    const getAlarmOptions: DurableObjectGetAlarmOptions = {
      allowConcurrency: true,
    };

    // These should all be valid type structures
    expect(getOptions).toBeDefined();
    expect(putOptions).toBeDefined();
    expect(setAlarmOptions).toBeDefined();
    expect(getAlarmOptions).toBeDefined();
  });
});

/**
 * Additional test suite to verify type compatibility at compile time
 * These tests use TypeScript's type system to verify correct typing
 */
describe('DoSQLStorage type compatibility checks', () => {
  /**
   * This test verifies that when the types are properly implemented,
   * the storage methods will accept the correct Cloudflare option types.
   *
   * Currently, because options is typed as `unknown`, these all compile
   * but they should only compile when proper types are used.
   */
  it('should accept proper Cloudflare option types in method calls', async () => {
    const storage = new DoSQLStorage({ id: 'test' });

    // These calls should work with proper typing
    const getOptions: DurableObjectGetOptions = { allowConcurrency: true };
    await storage.get('key', getOptions);

    const putOptions: DurableObjectPutOptions = { allowUnconfirmed: true };
    await storage.put('key', 'value', putOptions);

    const deleteOptions: DurableObjectPutOptions = { noCache: true };
    await storage.delete('key', deleteOptions);

    const deleteAllOptions: DurableObjectPutOptions = { allowConcurrency: false };
    await storage.deleteAll(deleteAllOptions);

    const setAlarmOptions: DurableObjectSetAlarmOptions = { allowConcurrency: true };
    await storage.setAlarm(Date.now() + 1000, setAlarmOptions);

    expect(true).toBe(true);
  });
});
