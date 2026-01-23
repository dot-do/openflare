/**
 * Configuration management commands for the OpenFlare CLI.
 *
 * Provides commands to get, set, list, and reset CLI configuration.
 * Configuration is stored locally using the conf package.
 *
 * @module commands/config
 */

import Conf from 'conf';
import { ValidationError } from '../utils/errors.js';

/**
 * OpenFlare configuration schema.
 */
interface OpenFlareConfig {
  /** Authentication settings */
  auth?: {
    /** OAuth domain for authentication */
    domain?: string;
    /** JWT token */
    jwt?: string;
  };
  /** Storage settings for R2/S3 */
  storage?: {
    /** S3-compatible endpoint URL */
    endpoint?: string;
    /** Bucket name */
    bucket?: string;
    /** Access key ID */
    accessKeyId?: string;
    /** Secret access key */
    secretAccessKey?: string;
  };
  /** Iceberg-specific settings */
  iceberg?: {
    /** Enable automatic checkpointing */
    autoCheckpoint?: boolean;
    /** Checkpoint interval in milliseconds */
    checkpointIntervalMs?: number;
  };
  /** Deployment defaults */
  deploy?: {
    /** Default platform for deployments */
    defaultPlatform?: string;
  };
}

// --- Config Store Management ---

/**
 * Create a new configuration store.
 * @internal
 */
export const createConfigStore = () => new Conf<OpenFlareConfig>({
  projectName: 'openflare',
});

/** Singleton config store instance */
let configStore: ReturnType<typeof createConfigStore> | null = null;

/**
 * Get the configuration store.
 * Creates the store on first access.
 * @internal
 */
export function getConfigStore(): ReturnType<typeof createConfigStore> {
  if (!configStore) {
    configStore = createConfigStore();
  }
  return configStore;
}

/**
 * Set a custom config store (for testing).
 * @param store - The store to use
 * @internal
 */
export function setConfigStore(store: ReturnType<typeof createConfigStore>): void {
  configStore = store;
}

/**
 * Reset the config store to allow fresh creation.
 * Useful for testing.
 * @internal
 */
export function resetConfigStore(): void {
  configStore = null;
}

// --- Public Commands ---

/**
 * Configuration management command handler.
 *
 * Supports the following actions:
 * - `set <key> <value>` - Set a configuration value
 * - `get <key>` - Get a configuration value
 * - `list` - List all configuration
 * - `reset` - Reset configuration to defaults
 *
 * @param action - The action to perform (set, get, list, reset)
 * @param key - The configuration key (for set/get)
 * @param value - The value to set (for set)
 *
 * @example
 * ```ts
 * // Set a value
 * await config('set', 'storage.bucket', 'my-bucket');
 *
 * // Get a value
 * await config('get', 'storage.bucket');
 *
 * // List all config
 * await config('list');
 *
 * // Reset to defaults
 * await config('reset');
 * ```
 */
export async function config(action: string, key?: string, value?: string): Promise<void> {
  const store = getConfigStore();

  switch (action) {
    case 'set':
      handleSet(store, key, value);
      break;

    case 'get':
      handleGet(store, key);
      break;

    case 'list':
      handleList(store);
      break;

    case 'reset':
      handleReset(store);
      break;

    default:
      console.error(`Unknown action: ${action}`);
      console.error('Valid actions: set, get, list, reset');
      process.exit(1);
  }
}

// --- Action Handlers ---

/**
 * Handle the 'set' action.
 */
function handleSet(
  store: ReturnType<typeof createConfigStore>,
  key?: string,
  value?: string
): void {
  if (!key || value === undefined) {
    console.error('Usage: openflare config set <key> <value>');
    console.error('');
    console.error('Examples:');
    console.error('  openflare config set storage.bucket my-bucket');
    console.error('  openflare config set iceberg.autoCheckpoint true');
    console.error('  openflare config set iceberg.checkpointIntervalMs 30000');
    process.exit(1);
  }

  setNestedValue(store, key, value);
  console.log(`Set ${key} = ${value}`);
}

/**
 * Handle the 'get' action.
 */
function handleGet(store: ReturnType<typeof createConfigStore>, key?: string): void {
  if (!key) {
    console.error('Usage: openflare config get <key>');
    console.error('');
    console.error('Examples:');
    console.error('  openflare config get storage.bucket');
    console.error('  openflare config get iceberg.autoCheckpoint');
    process.exit(1);
  }

  const val = getNestedValue(store, key);
  if (val === undefined) {
    console.log(`${key}: (not set)`);
  } else {
    console.log(`${key}: ${val}`);
  }
}

/**
 * Handle the 'list' action.
 */
function handleList(store: ReturnType<typeof createConfigStore>): void {
  const all = store.store;
  console.log(JSON.stringify(all, null, 2));
}

/**
 * Handle the 'reset' action.
 */
function handleReset(store: ReturnType<typeof createConfigStore>): void {
  store.clear();
  console.log('Configuration reset to defaults');
}

// --- Utility Functions ---

/**
 * Set a nested value in the config store using dot notation.
 *
 * @param store - The config store
 * @param key - Dot-separated key path (e.g., 'storage.bucket')
 * @param value - The value to set (strings are auto-parsed to boolean/number)
 */
function setNestedValue(
  store: ReturnType<typeof createConfigStore>,
  key: string,
  value: string
): void {
  const parts = key.split('.');
  const current = { ...store.store } as Record<string, unknown>;

  let obj = current;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!obj[parts[i]] || typeof obj[parts[i]] !== 'object') {
      obj[parts[i]] = {};
    }
    obj = obj[parts[i]] as Record<string, unknown>;
  }

  // Parse value type (boolean, number, or string)
  let parsed: unknown = value;
  if (value === 'true') {
    parsed = true;
  } else if (value === 'false') {
    parsed = false;
  } else if (!isNaN(Number(value)) && value.trim() !== '') {
    parsed = Number(value);
  }

  obj[parts[parts.length - 1]] = parsed;
  store.store = current as OpenFlareConfig;
}

/**
 * Get a nested value from the config store using dot notation.
 *
 * @param store - The config store
 * @param key - Dot-separated key path (e.g., 'storage.bucket')
 * @returns The value or undefined if not found
 */
function getNestedValue(
  store: ReturnType<typeof createConfigStore>,
  key: string
): unknown {
  const parts = key.split('.');
  let obj: unknown = store.store;

  for (const part of parts) {
    if (obj === null || obj === undefined || typeof obj !== 'object') {
      return undefined;
    }
    obj = (obj as Record<string, unknown>)[part];
  }

  return obj;
}
