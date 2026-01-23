/**
 * Reusable type guard utilities for OpenFlare
 *
 * This module provides type guards for:
 * - OpenFlare domain errors (DomainError and subclasses)
 * - Cloudflare Workers runtime bindings (DurableObjectStub, KVNamespace, R2Bucket, D1Database)
 *
 * @module @openflare/do/utils/type-guards
 */

import type {
  DurableObjectStub,
  KVNamespace,
  R2Bucket,
  D1Database,
} from '@cloudflare/workers-types';
import { DomainError } from '../errors/index.js';

/**
 * Type guard to check if a value is an OpenFlare DomainError
 *
 * This checks if the value is an instance of DomainError, which includes
 * all subclasses like ValidationError, NotFoundError, UnauthorizedError, etc.
 *
 * @param value - The value to check
 * @returns True if the value is a DomainError instance
 *
 * @example
 * ```typescript
 * try {
 *   throw new ValidationError('Invalid input');
 * } catch (error) {
 *   if (isOpenFlareError(error)) {
 *     // error is narrowed to DomainError
 *     console.log(error.code, error.message);
 *     return new Response(JSON.stringify(error.toApiError()), { status: error.httpStatus });
 *   }
 * }
 * ```
 */
export function isOpenFlareError(value: unknown): value is DomainError {
  return value instanceof DomainError;
}

/**
 * Type guard to check if a value is a Cloudflare DurableObjectStub
 *
 * Checks for the presence of required DurableObjectStub properties:
 * - id: object with toString() and equals() methods
 * - fetch: function to send requests to the Durable Object
 *
 * @param value - The value to check
 * @returns True if the value matches the DurableObjectStub interface
 *
 * @example
 * ```typescript
 * const binding = env.MY_DO;
 * if (isDurableObjectStub(binding)) {
 *   const response = await binding.fetch(new Request('http://do/'));
 * }
 * ```
 */
export function isDurableObjectStub(value: unknown): value is DurableObjectStub {
  if (value === null || value === undefined || typeof value !== 'object') {
    return false;
  }

  const obj = value as Record<string, unknown>;

  // Check for id property (must be an object with toString and equals)
  if (!obj.id || typeof obj.id !== 'object' || obj.id === null) {
    return false;
  }

  const id = obj.id as Record<string, unknown>;
  if (typeof id.toString !== 'function' || typeof id.equals !== 'function') {
    return false;
  }

  // Check for fetch method
  if (typeof obj.fetch !== 'function') {
    return false;
  }

  return true;
}

/**
 * Type guard to check if a value is a Cloudflare KVNamespace
 *
 * Checks for the presence of required KVNamespace methods:
 * - get: function to retrieve values
 * - put: function to store values
 * - delete: function to remove values
 * - list: function to list keys
 *
 * @param value - The value to check
 * @returns True if the value matches the KVNamespace interface
 *
 * @example
 * ```typescript
 * const binding = env.MY_KV;
 * if (isKVNamespace(binding)) {
 *   const value = await binding.get('key');
 * }
 * ```
 */
export function isKVNamespace(value: unknown): value is KVNamespace {
  if (value === null || value === undefined || typeof value !== 'object') {
    return false;
  }

  const obj = value as Record<string, unknown>;

  // Check for required KVNamespace methods
  if (typeof obj.get !== 'function') {
    return false;
  }
  if (typeof obj.put !== 'function') {
    return false;
  }
  if (typeof obj.delete !== 'function') {
    return false;
  }
  if (typeof obj.list !== 'function') {
    return false;
  }

  return true;
}

/**
 * Type guard to check if a value is a Cloudflare R2Bucket
 *
 * Checks for the presence of required R2Bucket methods:
 * - get: function to retrieve objects
 * - put: function to store objects
 * - delete: function to remove objects
 * - list: function to list objects
 * - head: function to get object metadata
 *
 * @param value - The value to check
 * @returns True if the value matches the R2Bucket interface
 *
 * @example
 * ```typescript
 * const binding = env.MY_R2;
 * if (isR2Bucket(binding)) {
 *   const object = await binding.get('key');
 * }
 * ```
 */
export function isR2Bucket(value: unknown): value is R2Bucket {
  if (value === null || value === undefined || typeof value !== 'object') {
    return false;
  }

  const obj = value as Record<string, unknown>;

  // Check for required R2Bucket methods
  if (typeof obj.get !== 'function') {
    return false;
  }
  if (typeof obj.put !== 'function') {
    return false;
  }
  if (typeof obj.delete !== 'function') {
    return false;
  }
  if (typeof obj.list !== 'function') {
    return false;
  }
  // R2Bucket has head method which distinguishes it from KVNamespace
  if (typeof obj.head !== 'function') {
    return false;
  }

  return true;
}

/**
 * Type guard to check if a value is a Cloudflare D1Database
 *
 * Checks for the presence of required D1Database methods:
 * - prepare: function to create prepared statements
 * - dump: function to export the database
 * - batch: function to run multiple statements
 * - exec: function to execute raw SQL
 *
 * @param value - The value to check
 * @returns True if the value matches the D1Database interface
 *
 * @example
 * ```typescript
 * const binding = env.MY_DB;
 * if (isD1Database(binding)) {
 *   const stmt = binding.prepare('SELECT * FROM users');
 *   const results = await stmt.all();
 * }
 * ```
 */
export function isD1Database(value: unknown): value is D1Database {
  if (value === null || value === undefined || typeof value !== 'object') {
    return false;
  }

  const obj = value as Record<string, unknown>;

  // Check for required D1Database methods
  if (typeof obj.prepare !== 'function') {
    return false;
  }
  if (typeof obj.dump !== 'function') {
    return false;
  }
  if (typeof obj.batch !== 'function') {
    return false;
  }
  if (typeof obj.exec !== 'function') {
    return false;
  }

  return true;
}
