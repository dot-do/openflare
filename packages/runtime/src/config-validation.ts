/**
 * @openflare/runtime configuration validation
 *
 * Provides Zod-based validation for RuntimeConfig with:
 * - Required field validation
 * - Type coercion for strings to numbers/booleans
 * - Default values
 * - Helpful error messages
 */

import { z } from 'zod';
import type { RuntimeConfig } from './index.js';

/**
 * Generate a unique instance ID
 */
function generateId(): string {
  return crypto.randomUUID();
}

/**
 * Coerce string to boolean (handles "false" string correctly)
 */
const coerceBoolean = z.union([
  z.boolean(),
  z.string().transform((val) => {
    const lower = val.toLowerCase();
    if (lower === 'false' || lower === '0' || lower === '') return false;
    return true;
  })
]);

/**
 * Zod schema for Iceberg configuration
 */
const IcebergConfigSchema = z.object({
  endpoint: z.string().url().refine(
    url => url.startsWith('https://'),
    { message: 'Endpoint must use HTTPS protocol' }
  ),
  bucket: z.string().min(1),
  accessKeyId: z.string().optional(),
  secretAccessKey: z.string().optional(),
  jwtToken: z.string().optional(),
  basePath: z.string().optional(),
  region: z.string().optional(),
  maxRetries: z.coerce.number().positive().optional(),
  retryDelayMs: z.coerce.number().positive().optional(),
}).refine(
  data => (data.accessKeyId && data.secretAccessKey) || data.jwtToken,
  { message: 'Either accessKeyId/secretAccessKey or jwtToken is required' }
);

/**
 * Zod schema for fencing configuration
 *
 * Note: Only lockDurationMs has a default. Other fields are truly optional.
 */
const FencingConfigSchema = z.object({
  lockDurationMs: z.coerce.number().positive().default(30000),
  quorumSize: z.coerce.number().positive().optional(),
  autoAcquireLock: coerceBoolean.optional(),
}).optional();

/**
 * Zod schema for workerd configuration
 */
const WorkerdConfigSchema = z.object({
  workerdPath: z.string().min(1).optional(),
  binaryPath: z.string().min(1).optional(),
  configDir: z.string().min(1).optional(),
  socketDir: z.string().min(1).optional(),
}).optional();

/**
 * Zod schema for RuntimeConfig
 *
 * Validates:
 * - Required iceberg configuration
 * - Optional fencing, workerd configurations
 * - Type coercion for numbers and booleans
 * - Default values
 * - Strict mode (no extra properties)
 */
export const RuntimeConfigSchema = z.object({
  instanceId: z.string().optional().default(() => generateId()),
  iceberg: IcebergConfigSchema,
  fencing: FencingConfigSchema,
  workerd: WorkerdConfigSchema,
  autoAcquireLock: coerceBoolean.default(true),
  autoPersist: coerceBoolean.default(true),
  checkpointIntervalMs: z.coerce.number().positive().default(60000),
}).strict();

/**
 * Validate a RuntimeConfig object
 *
 * @param config - The configuration to validate
 * @returns The validated and typed configuration
 * @throws {z.ZodError} If validation fails
 *
 * @example
 * ```typescript
 * import { validateConfig } from '@openflare/runtime/config-validation';
 *
 * const config = validateConfig({
 *   iceberg: {
 *     endpoint: 'https://s3.amazonaws.com',
 *     bucket: 'my-bucket',
 *     accessKeyId: 'AKIA...',
 *     secretAccessKey: '...',
 *   }
 * });
 * ```
 */
export function validateConfig(config: unknown): RuntimeConfig {
  return RuntimeConfigSchema.parse(config);
}
