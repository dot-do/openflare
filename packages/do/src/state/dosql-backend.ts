/**
 * DoSQL Storage Backend - Implements DurableObjectStorage using @dotdo/dosql
 *
 * Replaces sql.js with a lightweight in-memory key-value store with:
 * - No WASM overhead (sql.js is ~600KB)
 * - Native FSX backends for DO storage and R2
 * - SnapshotManager for Iceberg-compatible persistence
 *
 * @module @openflare/do/state/dosql-backend
 */

import type { DurableObjectStorage, DurableObjectId } from '@cloudflare/workers-types';
// Import FSX backends and utilities
import {
  SnapshotManager,
  buildManifest,
  MemoryFSXBackend,
  createDOBackend,
  type FSXBackend,
  type ManifestEntry,
  type DurableObjectStorageLike,
} from '@dotdo/dosql/fsx';

// ============================================================================
// Serialization Utilities (same as sql.js version for compatibility)
// ============================================================================

/** Type marker for serialized special values */
interface TypedValue {
  __type: string;
  value?: unknown;
}

/**
 * Serialize a JavaScript value for storage.
 */
function serialize(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return '{"__type":"undefined"}';

  const type = typeof value;
  if (type === 'string' || type === 'boolean') {
    return JSON.stringify(value);
  }
  if (type === 'number') {
    if (Number.isNaN(value)) return '{"__type":"NaN"}';
    if (value === Infinity) return '{"__type":"Infinity"}';
    if (value === -Infinity) return '{"__type":"-Infinity"}';
    return JSON.stringify(value);
  }

  return JSON.stringify(value, (_, v) => {
    if (v === undefined) return { __type: 'undefined' };
    if (typeof v === 'number') {
      if (Number.isNaN(v)) return { __type: 'NaN' };
      if (v === Infinity) return { __type: 'Infinity' };
      if (v === -Infinity) return { __type: '-Infinity' };
    }
    if (typeof v === 'bigint') return { __type: 'bigint', value: v.toString() };
    if (v instanceof Date) return { __type: 'Date', value: v.toISOString() };
    if (v instanceof Uint8Array) return { __type: 'Uint8Array', value: Array.from(v) };
    if (v instanceof ArrayBuffer) return { __type: 'ArrayBuffer', value: Array.from(new Uint8Array(v)) };
    if (v instanceof Map) return { __type: 'Map', value: Array.from(v.entries()) };
    if (v instanceof Set) return { __type: 'Set', value: Array.from(v) };
    return v;
  });
}

/**
 * Deserialize a stored JSON string back to JavaScript.
 */
function deserialize<T>(json: string): T {
  return JSON.parse(json, (_, v) => {
    if (v && typeof v === 'object' && '__type' in v) {
      const typed = v as TypedValue;
      switch (typed.__type) {
        case 'undefined': return undefined;
        case 'NaN': return NaN;
        case 'Infinity': return Infinity;
        case '-Infinity': return -Infinity;
        case 'bigint': return BigInt(typed.value as string);
        case 'Date': return new Date(typed.value as string);
        case 'Uint8Array': return new Uint8Array(typed.value as number[]);
        case 'ArrayBuffer': return new Uint8Array(typed.value as number[]).buffer;
        case 'Map': return new Map(typed.value as [unknown, unknown][]);
        case 'Set': return new Set(typed.value as unknown[]);
      }
    }
    return v;
  });
}

// ============================================================================
// DoSQL Persistence Adapter
// ============================================================================

/**
 * Adapter that bridges DoSQL's SnapshotManager with IcebergAdapter interface
 */
export interface DoSQLPersistenceAdapter {
  /** Load the latest snapshot and return the KV data */
  loadLatestSnapshot(doId: string): Promise<Map<string, string> | null>;

  /** Save current KV data as a new snapshot */
  saveSnapshot(doId: string, data: Map<string, string>): Promise<void>;
}

/**
 * Create a persistence adapter using dosql's FSX backends
 */
export function createDoSQLPersistenceAdapter(
  storage: FSXBackend
): DoSQLPersistenceAdapter {
  const snapshotManager = new SnapshotManager(storage);

  return {
    async loadLatestSnapshot(doId: string): Promise<Map<string, string> | null> {
      const snapshot = await snapshotManager.getLatestSnapshot(doId);
      if (!snapshot) return null;

      // Load the KV data from the snapshot manifest
      const kvData = new Map<string, string>();

      for (const entry of snapshot.manifest.entries) {
        // Each entry represents a KV path: kv/{key} -> value
        if (entry.path.startsWith('kv/')) {
          const key = entry.path.slice(3); // Remove 'kv/' prefix
          const data = await storage.read(entry.path);
          if (data) {
            kvData.set(key, new TextDecoder().decode(data));
          }
        }
      }

      return kvData;
    },

    async saveSnapshot(doId: string, data: Map<string, string>): Promise<void> {
      // Build manifest entries for all KV pairs
      const entries: ManifestEntry[] = [];
      const version = Date.now();

      for (const [key, value] of data) {
        const path = `kv/${key}`;
        const encoded = new TextEncoder().encode(value);

        // Write the data to storage
        await storage.write(path, encoded);

        // Create manifest entry
        entries.push({
          path,
          size: encoded.length,
          version,
          hash: '', // Simplified - in production compute hash
        });
      }

      // Create snapshot
      const manifest = buildManifest(entries);
      await snapshotManager.createSnapshot(doId, version, manifest);
    },
  };
}

// ============================================================================
// Minimal In-Memory SQL Engine (for SQL API compatibility)
// ============================================================================

interface TableColumn {
  name: string;
  type: string;
}

interface Table {
  columns: TableColumn[];
  rows: Map<string, Record<string, unknown>>;
  autoIncrement: number;
}

/**
 * Minimal SQL engine for compatibility with sql.exec() API
 */
class MinimalSQLEngine {
  private tables = new Map<string, Table>();

  exec(sql: string, params: unknown[]): { rows: Record<string, unknown>[]; changes: number } {
    const normalizedSql = sql.trim();
    const upperSql = normalizedSql.toUpperCase();

    if (upperSql.startsWith('CREATE TABLE')) {
      return this.createTable(normalizedSql);
    }
    if (upperSql.startsWith('INSERT')) {
      return this.insert(normalizedSql, params);
    }
    if (upperSql.startsWith('SELECT')) {
      return this.select(normalizedSql, params);
    }
    if (upperSql.startsWith('UPDATE')) {
      return this.update(normalizedSql, params);
    }
    if (upperSql.startsWith('DELETE')) {
      return this.delete(normalizedSql, params);
    }
    if (upperSql.startsWith('PRAGMA')) {
      return { rows: [], changes: 0 }; // Ignore pragmas
    }

    throw new Error(`Unsupported SQL: ${sql}`);
  }

  private createTable(sql: string): { rows: Record<string, unknown>[]; changes: number } {
    // Simple CREATE TABLE parsing
    const match = sql.match(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:"([^"]+)"|(\w+))\s*\(([\s\S]+)\)/i);
    if (!match) {
      throw new Error(`Invalid CREATE TABLE syntax: ${sql}`);
    }

    const tableName = match[1] || match[2];
    const columnDefs = match[3];

    const columns: TableColumn[] = [];
    const parts = columnDefs.split(',');
    for (const part of parts) {
      const trimmed = part.trim();
      // Skip constraints like PRIMARY KEY, UNIQUE, etc.
      if (/^(PRIMARY|UNIQUE|FOREIGN|CHECK|CONSTRAINT)/i.test(trimmed)) {
        continue;
      }
      const colMatch = trimmed.match(/^(\w+)\s+(\w+)/);
      if (colMatch) {
        columns.push({
          name: colMatch[1],
          type: colMatch[2].toUpperCase(),
        });
      }
    }

    this.tables.set(tableName, {
      columns,
      rows: new Map(),
      autoIncrement: 1,
    });

    return { rows: [], changes: 0 };
  }

  private insert(sql: string, params: unknown[]): { rows: Record<string, unknown>[]; changes: number } {
    // Check for multi-value INSERT: INSERT INTO t (cols) VALUES (v1), (v2), ...
    const multiMatch = sql.match(/INSERT\s+INTO\s+(?:"([^"]+)"|(\w+))\s*\(([^)]+)\)\s*VALUES\s*(.*)/is);
    if (multiMatch) {
      const tableName = multiMatch[1] || multiMatch[2];
      const columnList = multiMatch[3].split(',').map(c => c.trim());
      const valuesStr = multiMatch[4];

      const table = this.tables.get(tableName);
      if (!table) {
        throw new Error(`Table not found: ${tableName}`);
      }

      // Parse multiple value sets: (v1, v2), (v3, v4)
      const valueSets: string[][] = [];
      const valueSetRegex = /\(([^)]+)\)/g;
      let valueSetMatch;
      while ((valueSetMatch = valueSetRegex.exec(valuesStr)) !== null) {
        valueSets.push(valueSetMatch[1].split(',').map(v => v.trim()));
      }

      if (valueSets.length === 0) {
        throw new Error(`Invalid INSERT VALUES syntax: ${sql}`);
      }

      let paramIdx = 0;
      let changes = 0;

      for (const valueList of valueSets) {
        const row: Record<string, unknown> = {};

        for (let i = 0; i < columnList.length; i++) {
          const col = columnList[i];
          const val = i < valueList.length ? valueList[i] : 'NULL';

          if (val === '?') {
            row[col] = params[paramIdx++];
          } else if (val.startsWith("'") && val.endsWith("'")) {
            row[col] = val.slice(1, -1);
          } else if (!isNaN(Number(val))) {
            row[col] = Number(val);
          } else if (val.toUpperCase() === 'NULL') {
            row[col] = null;
          } else {
            row[col] = val;
          }
        }

        // Auto-generate ID if not provided
        const idCol = table.columns.find(c => c.name.toLowerCase() === 'id' && c.type === 'INTEGER');
        if (idCol && row[idCol.name] === undefined) {
          row[idCol.name] = table.autoIncrement++;
        }

        const id = row['id'] ?? table.autoIncrement++;
        table.rows.set(String(id), row);
        changes++;
      }

      return { rows: [], changes };
    }

    // Try INSERT INTO t VALUES format (no column list)
    const noColMatch = sql.match(/INSERT\s+INTO\s+(?:"([^"]+)"|(\w+))\s+VALUES\s*\(([^)]+)\)/i);
    if (noColMatch) {
      const tableName = noColMatch[1] || noColMatch[2];
      const valueList = noColMatch[3].split(',').map(v => v.trim());

      const table = this.tables.get(tableName);
      if (!table) {
        throw new Error(`Table not found: ${tableName}`);
      }

      const columnList = table.columns.map(c => c.name);
      const row: Record<string, unknown> = {};
      let paramIdx = 0;

      for (let i = 0; i < columnList.length; i++) {
        const col = columnList[i];
        const val = i < valueList.length ? valueList[i] : 'NULL';

        if (val === '?') {
          row[col] = params[paramIdx++];
        } else if (val.startsWith("'") && val.endsWith("'")) {
          row[col] = val.slice(1, -1);
        } else if (!isNaN(Number(val))) {
          row[col] = Number(val);
        } else if (val.toUpperCase() === 'NULL') {
          row[col] = null;
        } else {
          row[col] = val;
        }
      }

      const idCol = table.columns.find(c => c.name.toLowerCase() === 'id' && c.type === 'INTEGER');
      if (idCol && row[idCol.name] === undefined) {
        row[idCol.name] = table.autoIncrement++;
      }

      const id = row['id'] ?? table.autoIncrement++;
      table.rows.set(String(id), row);

      return { rows: [], changes: 1 };
    }

    throw new Error(`Invalid INSERT syntax: ${sql}`);
  }

  private select(sql: string, params: unknown[]): { rows: Record<string, unknown>[]; changes: number } {
    // Simple SELECT * FROM table WHERE col = ?
    const fromMatch = sql.match(/FROM\s+(?:"([^"]+)"|(\w+))/i);
    if (!fromMatch) {
      // Handle SELECT 1 as value (constant expression)
      const constMatch = sql.match(/SELECT\s+(.+)/i);
      if (constMatch) {
        const expr = constMatch[1].trim();
        // Parse expressions like "1 as value"
        const aliasMatch = expr.match(/(\d+)\s+as\s+(\w+)/i);
        if (aliasMatch) {
          return { rows: [{ [aliasMatch[2]]: Number(aliasMatch[1]) }], changes: 0 };
        }
      }
      return { rows: [], changes: 0 };
    }

    const tableName = fromMatch[1] || fromMatch[2];
    const table = this.tables.get(tableName);
    if (!table) {
      throw new Error(`Table not found: ${tableName}`);
    }

    let rows = Array.from(table.rows.values());

    // Parse WHERE clause
    const whereMatch = sql.match(/WHERE\s+(.+?)(?:\s+ORDER|\s+LIMIT|\s*$)/i);
    if (whereMatch) {
      rows = this.filterRows(rows, whereMatch[1], params);
    }

    // Parse ORDER BY
    const orderMatch = sql.match(/ORDER\s+BY\s+(\w+)(?:\s+(ASC|DESC))?/i);
    if (orderMatch) {
      const col = orderMatch[1];
      const desc = orderMatch[2]?.toUpperCase() === 'DESC';
      rows = rows.sort((a, b) => {
        const aVal = a[col];
        const bVal = b[col];
        if (aVal === bVal) return 0;
        if (aVal === null || aVal === undefined) return desc ? -1 : 1;
        if (bVal === null || bVal === undefined) return desc ? 1 : -1;
        const cmp = aVal < bVal ? -1 : 1;
        return desc ? -cmp : cmp;
      });
    }

    // Parse LIMIT
    const limitMatch = sql.match(/LIMIT\s+(\d+)/i);
    if (limitMatch) {
      rows = rows.slice(0, Number(limitMatch[1]));
    }

    return { rows, changes: 0 };
  }

  private update(sql: string, params: unknown[]): { rows: Record<string, unknown>[]; changes: number } {
    const match = sql.match(/UPDATE\s+(?:"([^"]+)"|(\w+))\s+SET\s+(.+?)(?:\s+WHERE\s+(.+))?$/i);
    if (!match) {
      throw new Error(`Invalid UPDATE syntax: ${sql}`);
    }

    const tableName = match[1] || match[2];
    const setClause = match[3];
    const whereClause = match[4];

    const table = this.tables.get(tableName);
    if (!table) {
      throw new Error(`Table not found: ${tableName}`);
    }

    let rows = Array.from(table.rows.entries());

    // Count params used in SET clause
    const setParams = (setClause.match(/\?/g) || []).length;
    let paramIdx = 0;

    // Parse SET assignments
    const assignments = setClause.split(',').map(a => {
      const [col, expr] = a.split('=').map(s => s.trim());
      return { col, expr };
    });

    // Apply WHERE filter
    if (whereClause) {
      const whereParams = params.slice(setParams);
      rows = rows.filter(([_, row]) => this.evaluateCondition(row, whereClause, whereParams));
    }

    // Apply updates
    let changes = 0;
    for (const [id, row] of rows) {
      paramIdx = 0;
      for (const { col, expr } of assignments) {
        if (expr === '?') {
          row[col] = params[paramIdx++];
        } else if (expr.includes('+')) {
          // Handle col + ?
          const addMatch = expr.match(/(\w+)\s*\+\s*(.+)/);
          if (addMatch) {
            const baseCol = addMatch[1];
            const addExpr = addMatch[2].trim();
            const addVal = addExpr === '?' ? Number(params[paramIdx++]) : Number(addExpr);
            row[col] = Number(row[baseCol] ?? 0) + addVal;
          }
        } else if (expr.startsWith("'")) {
          row[col] = expr.slice(1, -1);
        } else if (!isNaN(Number(expr))) {
          row[col] = Number(expr);
        }
      }
      table.rows.set(id, row);
      changes++;
    }

    return { rows: [], changes };
  }

  private delete(sql: string, params: unknown[]): { rows: Record<string, unknown>[]; changes: number } {
    const match = sql.match(/DELETE\s+FROM\s+(?:"([^"]+)"|(\w+))(?:\s+WHERE\s+(.+))?$/i);
    if (!match) {
      throw new Error(`Invalid DELETE syntax: ${sql}`);
    }

    const tableName = match[1] || match[2];
    const whereClause = match[3];

    const table = this.tables.get(tableName);
    if (!table) {
      throw new Error(`Table not found: ${tableName}`);
    }

    let changes = 0;

    if (whereClause) {
      const idsToDelete: string[] = [];
      for (const [id, row] of table.rows) {
        if (this.evaluateCondition(row, whereClause, params)) {
          idsToDelete.push(id);
        }
      }
      for (const id of idsToDelete) {
        table.rows.delete(id);
        changes++;
      }
    } else {
      changes = table.rows.size;
      table.rows.clear();
    }

    return { rows: [], changes };
  }

  private filterRows(rows: Record<string, unknown>[], where: string, params: unknown[]): Record<string, unknown>[] {
    return rows.filter(row => this.evaluateCondition(row, where, params));
  }

  private evaluateCondition(row: Record<string, unknown>, condition: string, params: unknown[]): boolean {
    // Split by AND
    const conditions = condition.split(/\s+AND\s+/i);
    let paramIdx = 0;

    for (const cond of conditions) {
      const match = cond.match(/(\w+)\s*(=|!=|<>|>|<|>=|<=|LIKE|IS)\s*(.+)/i);
      if (!match) continue;

      const [, col, op, valExpr] = match;
      const rowVal = row[col];
      let compareVal: unknown;

      if (valExpr.trim() === '?') {
        compareVal = params[paramIdx++];
      } else if (valExpr.startsWith("'")) {
        compareVal = valExpr.slice(1, -1);
      } else if (valExpr.toUpperCase() === 'NULL') {
        compareVal = null;
      } else if (!isNaN(Number(valExpr))) {
        compareVal = Number(valExpr);
      } else {
        compareVal = valExpr;
      }

      switch (op.toUpperCase()) {
        case '=':
          if (rowVal !== compareVal) return false;
          break;
        case '!=':
        case '<>':
          if (rowVal === compareVal) return false;
          break;
        case '>':
          if (!(Number(rowVal) > Number(compareVal))) return false;
          break;
        case '<':
          if (!(Number(rowVal) < Number(compareVal))) return false;
          break;
        case '>=':
          if (!(Number(rowVal) >= Number(compareVal))) return false;
          break;
        case '<=':
          if (!(Number(rowVal) <= Number(compareVal))) return false;
          break;
        case 'IS':
          if (compareVal === null && rowVal !== null) return false;
          break;
        case 'LIKE':
          if (typeof rowVal === 'string' && typeof compareVal === 'string') {
            const regex = new RegExp('^' + compareVal.replace(/%/g, '.*').replace(/_/g, '.') + '$', 'i');
            if (!regex.test(rowVal)) return false;
          }
          break;
      }
    }

    return true;
  }
}

// ============================================================================
// DoSQL Storage Backend
// ============================================================================

/**
 * Configuration options for DoSQLStorage
 */
export interface DoSQLStorageOptions {
  /** Unique identifier for this DO instance */
  id: string;

  /** FSX backend for persistence (optional - uses MemoryFSXBackend if not provided) */
  fsxBackend?: FSXBackend;

  /** Enable automatic snapshots (default: false) */
  autoSnapshot?: boolean;
}

/**
 * DoSQL-based storage implementation using a lightweight in-memory KV store
 * and MinimalSQLEngine for SQL compatibility.
 */
export class DoSQLStorage {
  private readonly _kvStore = new Map<string, string>();
  private readonly _sqlEngine = new MinimalSQLEngine();
  private readonly _fsxBackend: FSXBackend;
  private readonly _persistence: DoSQLPersistenceAdapter;
  private readonly _options: DoSQLStorageOptions;
  private _alarm: number | null = null;
  private _loaded: boolean = false;
  private _changeCount: number = 0;
  private _inTransaction: boolean = false;
  private _transactionRollback: boolean = false;

  constructor(options: DoSQLStorageOptions) {
    this._options = options;

    // Use provided FSX backend or create in-memory one
    this._fsxBackend = options.fsxBackend ?? new MemoryFSXBackend();
    this._persistence = createDoSQLPersistenceAdapter(this._fsxBackend);
  }

  /**
   * Load state from the persistence layer
   */
  async load(): Promise<void> {
    if (this._loaded) return;

    const data = await this._persistence.loadLatestSnapshot(this._options.id);
    if (data) {
      // Restore KV data
      for (const [key, value] of data) {
        this._kvStore.set(key, value);
      }
    }

    this._loaded = true;
  }

  /**
   * Save state to the persistence layer
   */
  async save(): Promise<void> {
    await this._persistence.saveSnapshot(this._options.id, this._kvStore);
  }

  // ============================================================================
  // DurableObjectStorage interface methods
  // ============================================================================

  async get<T = unknown>(key: string): Promise<T | undefined>;
  async get<T = unknown>(keys: string[]): Promise<Map<string, T>>;
  async get<T = unknown>(key: string, options: unknown): Promise<T | undefined>;
  async get<T = unknown>(keys: string[], options: unknown): Promise<Map<string, T>>;
  async get<T = unknown>(
    keyOrKeys: string | string[],
    _options?: unknown
  ): Promise<T | undefined | Map<string, T>> {
    if (Array.isArray(keyOrKeys)) {
      const result = new Map<string, T>();
      for (const key of keyOrKeys) {
        const value = this._kvStore.get(key);
        if (value !== undefined) {
          result.set(key, deserialize<T>(value));
        }
      }
      return result;
    } else {
      const value = this._kvStore.get(keyOrKeys);
      if (value !== undefined) {
        return deserialize<T>(value);
      }
      return undefined;
    }
  }

  async put<T>(key: string, value: T): Promise<void>;
  async put<T>(key: string, value: T, options: unknown): Promise<void>;
  async put<T>(entries: Map<string, T>): Promise<void>;
  async put<T>(entries: Map<string, T>, options: unknown): Promise<void>;
  async put(entries: Record<string, unknown>): Promise<void>;
  async put<T>(
    keyOrEntries: string | Map<string, T> | Record<string, unknown>,
    valueOrOptions?: T | unknown,
    _options?: unknown
  ): Promise<void> {
    this._changeCount++;

    if (typeof keyOrEntries === 'string') {
      const serialized = serialize(valueOrOptions);
      this._kvStore.set(keyOrEntries, serialized);
    } else {
      const entries = keyOrEntries instanceof Map
        ? Array.from(keyOrEntries.entries())
        : Object.entries(keyOrEntries);

      for (const [key, value] of entries) {
        const serialized = serialize(value);
        this._kvStore.set(key, serialized);
      }
    }
  }

  async delete(key: string): Promise<boolean>;
  async delete(key: string, options: unknown): Promise<boolean>;
  async delete(keys: string[]): Promise<number>;
  async delete(keys: string[], options: unknown): Promise<number>;
  async delete(
    keyOrKeys: string | string[],
    _options?: unknown
  ): Promise<boolean | number> {
    this._changeCount++;

    if (Array.isArray(keyOrKeys)) {
      let count = 0;
      for (const key of keyOrKeys) {
        if (this._kvStore.delete(key)) {
          count++;
        }
      }
      return count;
    } else {
      return this._kvStore.delete(keyOrKeys);
    }
  }

  async deleteAll(_options?: unknown): Promise<void> {
    this._changeCount++;
    this._kvStore.clear();
  }

  async list<T = unknown>(options?: {
    start?: string;
    startAfter?: string;
    end?: string;
    prefix?: string;
    reverse?: boolean;
    limit?: number;
    allowConcurrency?: boolean;
    noCache?: boolean;
  }): Promise<Map<string, T>> {
    const result = new Map<string, T>();

    // Get all keys and sort them
    let keys = Array.from(this._kvStore.keys()).sort();

    // Apply prefix filter
    if (options?.prefix) {
      keys = keys.filter(k => k.startsWith(options.prefix!));
    }

    // Apply start filter
    if (options?.start) {
      keys = keys.filter(k => k >= options.start!);
    }

    // Apply startAfter filter
    if (options?.startAfter) {
      keys = keys.filter(k => k > options.startAfter!);
    }

    // Apply end filter
    if (options?.end) {
      keys = keys.filter(k => k < options.end!);
    }

    // Apply reverse
    if (options?.reverse) {
      keys = keys.reverse();
    }

    // Apply limit
    if (options?.limit !== undefined) {
      keys = keys.slice(0, options.limit);
    }

    // Build result map
    for (const key of keys) {
      const value = this._kvStore.get(key);
      if (value !== undefined) {
        result.set(key, deserialize<T>(value));
      }
    }

    return result;
  }

  async transaction<T>(closure: (txn: DoSQLTransaction) => Promise<T>): Promise<T>;
  async transaction<T>(options: unknown, closure: (txn: DoSQLTransaction) => Promise<T>): Promise<T>;
  async transaction<T>(
    closureOrOptions: ((txn: DoSQLTransaction) => Promise<T>) | unknown,
    maybeClosure?: (txn: DoSQLTransaction) => Promise<T>
  ): Promise<T> {
    const closure = typeof closureOrOptions === 'function'
      ? closureOrOptions as (txn: DoSQLTransaction) => Promise<T>
      : maybeClosure!;

    // Take a snapshot of current KV data for rollback
    const snapshot = new Map(this._kvStore);

    this._inTransaction = true;
    this._transactionRollback = false;

    const txn = new DoSQLTransaction(this);

    try {
      const txnResult = await closure(txn);
      if (this._transactionRollback) {
        this._kvStore.clear();
        for (const [k, v] of snapshot) {
          this._kvStore.set(k, v);
        }
        throw new Error('Transaction rolled back');
      }
      return txnResult;
    } catch (error) {
      this._kvStore.clear();
      for (const [k, v] of snapshot) {
        this._kvStore.set(k, v);
      }
      throw error;
    } finally {
      this._inTransaction = false;
      this._transactionRollback = false;
    }
  }

  markRollback(): void {
    this._transactionRollback = true;
  }

  // ============================================================================
  // Alarm Methods
  // ============================================================================

  async getAlarm(_options?: unknown): Promise<number | null> {
    return this._alarm;
  }

  async setAlarm(scheduledTime: number | Date, _options?: unknown): Promise<void> {
    this._alarm = scheduledTime instanceof Date
      ? scheduledTime.getTime()
      : scheduledTime;
  }

  async deleteAlarm(_options?: unknown): Promise<void> {
    this._alarm = null;
  }

  async sync(): Promise<void> {
    // No-op: writes are synchronous
  }

  // ============================================================================
  // SQL API
  // ============================================================================

  get sql(): DoSQLSqlStorage {
    return new DoSQLSqlStorage(this._sqlEngine);
  }
}

// ============================================================================
// SQL Storage Interface
// ============================================================================

interface SqlExecResult {
  results: Record<string, unknown>[];
  changes: number;
}

class DoSQLSqlStorage {
  private readonly _engine: MinimalSQLEngine;

  constructor(engine: MinimalSQLEngine) {
    this._engine = engine;
  }

  async exec(query: string, ...params: unknown[]): Promise<SqlExecResult> {
    const result = this._engine.exec(query, params);

    return {
      results: result.rows,
      changes: result.changes ?? 0,
    };
  }
}

// ============================================================================
// Transaction Wrapper
// ============================================================================

class DoSQLTransaction {
  private readonly _storage: DoSQLStorage;

  constructor(storage: DoSQLStorage) {
    this._storage = storage;
  }

  async get<T = unknown>(key: string): Promise<T | undefined>;
  async get<T = unknown>(keys: string[]): Promise<Map<string, T>>;
  async get<T = unknown>(keyOrKeys: string | string[]): Promise<T | undefined | Map<string, T>> {
    if (Array.isArray(keyOrKeys)) {
      return this._storage.get<T>(keyOrKeys);
    }
    return this._storage.get<T>(keyOrKeys);
  }

  async put<T>(key: string, value: T): Promise<void>;
  async put<T>(entries: Map<string, T>): Promise<void>;
  async put<T>(keyOrEntries: string | Map<string, T>, value?: T): Promise<void> {
    if (typeof keyOrEntries === 'string') {
      return this._storage.put(keyOrEntries, value!);
    }
    return this._storage.put(keyOrEntries);
  }

  async delete(key: string): Promise<boolean>;
  async delete(keys: string[]): Promise<number>;
  async delete(keyOrKeys: string | string[]): Promise<boolean | number> {
    if (Array.isArray(keyOrKeys)) {
      return this._storage.delete(keyOrKeys);
    }
    return this._storage.delete(keyOrKeys);
  }

  async deleteAll(): Promise<void> {
    return this._storage.deleteAll();
  }

  async list<T = unknown>(options?: {
    start?: string;
    startAfter?: string;
    end?: string;
    prefix?: string;
    reverse?: boolean;
    limit?: number;
  }): Promise<Map<string, T>> {
    return this._storage.list<T>(options);
  }

  rollback(): void {
    this._storage.markRollback();
  }
}

// ============================================================================
// Factory Functions
// ============================================================================

/**
 * Create a DoSQL storage backend
 */
export function createDoSQLStorage(options: DoSQLStorageOptions): DoSQLStorage {
  return new DoSQLStorage(options);
}

/**
 * Create a DoSQL storage backend with DO storage FSX backend
 */
export function createDoSQLStorageWithDO(
  doId: string,
  doStorage: DurableObjectStorageLike
): DoSQLStorage {
  const fsxBackend = createDOBackend(doStorage);
  return new DoSQLStorage({
    id: doId,
    fsxBackend,
  });
}

export type { DoSQLTransaction };
