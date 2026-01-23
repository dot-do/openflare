/**
 * @openflare/d1 - Portable D1 Database implementation
 *
 * Provides a fully Cloudflare D1-compatible SQL database interface using better-sqlite3,
 * enabling local development and testing without Cloudflare infrastructure.
 *
 * @example Basic database operations
 * ```typescript
 * import { createD1Database } from '@openflare/d1';
 *
 * // Create in-memory database for testing
 * const db = createD1Database(':memory:');
 *
 * // Create tables
 * await db.exec(`
 *   CREATE TABLE users (
 *     id INTEGER PRIMARY KEY AUTOINCREMENT,
 *     name TEXT NOT NULL,
 *     email TEXT UNIQUE NOT NULL,
 *     created_at DATETIME DEFAULT CURRENT_TIMESTAMP
 *   )
 * `);
 *
 * // Insert data
 * const result = await db.prepare(
 *   'INSERT INTO users (name, email) VALUES (?, ?)'
 * ).bind('Alice', 'alice@example.com').run();
 *
 * console.log('Inserted user with ID:', result.meta.last_row_id);
 * ```
 *
 * @example Query data with prepared statements
 * ```typescript
 * import { createD1Database } from '@openflare/d1';
 *
 * const db = createD1Database('./app.db');
 *
 * // Query single row
 * const user = await db.prepare(
 *   'SELECT * FROM users WHERE id = ?'
 * ).bind(1).first();
 *
 * console.log(user); // { id: 1, name: 'Alice', email: 'alice@example.com' }
 *
 * // Query all rows
 * const allUsers = await db.prepare(
 *   'SELECT * FROM users WHERE created_at > ?'
 * ).bind('2024-01-01').all();
 *
 * console.log(`Found ${allUsers.results.length} users`);
 * for (const user of allUsers.results) {
 *   console.log(`${user.name} - ${user.email}`);
 * }
 * ```
 *
 * @example Batch operations for efficiency
 * ```typescript
 * import { createD1Database } from '@openflare/d1';
 *
 * const db = createD1Database('./app.db');
 *
 * // Execute multiple statements in a single batch
 * const statements = [
 *   db.prepare('INSERT INTO users (name, email) VALUES (?, ?)').bind('Bob', 'bob@example.com'),
 *   db.prepare('INSERT INTO users (name, email) VALUES (?, ?)').bind('Carol', 'carol@example.com'),
 *   db.prepare('UPDATE users SET name = ? WHERE id = ?').bind('Alice Updated', 1)
 * ];
 *
 * const results = await db.batch(statements);
 *
 * results.forEach((result, i) => {
 *   if (result.success) {
 *     console.log(`Statement ${i + 1} succeeded`);
 *   } else {
 *     console.error(`Statement ${i + 1} failed:`, result.error);
 *   }
 * });
 * ```
 *
 * @example Using in Workers/Durable Objects
 * ```typescript
 * import { createD1Database } from '@openflare/d1';
 *
 * export default {
 *   async fetch(request: Request, env: Env) {
 *     // In production, env.DB would be bound D1 database
 *     // In development, use local D1 implementation
 *     const db = env.DB || createD1Database('./dev.db');
 *
 *     // Query data
 *     const { results } = await db.prepare(
 *       'SELECT COUNT(*) as count FROM page_views WHERE path = ?'
 *     ).bind(new URL(request.url).pathname).all();
 *
 *     return new Response(JSON.stringify(results[0]));
 *   }
 * };
 * ```
 *
 * @example Transactions with error handling
 * ```typescript
 * import { createD1Database } from '@openflare/d1';
 *
 * const db = createD1Database('./app.db');
 *
 * try {
 *   // Start transaction
 *   await db.exec('BEGIN TRANSACTION');
 *
 *   // Multiple operations
 *   await db.prepare('UPDATE accounts SET balance = balance - ? WHERE id = ?')
 *     .bind(100, 1).run();
 *
 *   await db.prepare('UPDATE accounts SET balance = balance + ? WHERE id = ?')
 *     .bind(100, 2).run();
 *
 *   // Commit transaction
 *   await db.exec('COMMIT');
 * } catch (error) {
 *   // Rollback on error
 *   await db.exec('ROLLBACK');
 *   throw error;
 * }
 * ```
 *
 * @example Working with complex data types
 * ```typescript
 * import { createD1Database } from '@openflare/d1';
 *
 * const db = createD1Database('./app.db');
 *
 * // Store JSON data
 * await db.prepare(`
 *   CREATE TABLE IF NOT EXISTS settings (
 *     key TEXT PRIMARY KEY,
 *     value TEXT NOT NULL
 *   )
 * `).run();
 *
 * const config = { theme: 'dark', notifications: true, limit: 100 };
 * await db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)')
 *   .bind('user_config', JSON.stringify(config))
 *   .run();
 *
 * // Retrieve and parse JSON
 * const row = await db.prepare('SELECT value FROM settings WHERE key = ?')
 *   .bind('user_config')
 *   .first();
 *
 * const retrievedConfig = JSON.parse(row.value);
 * console.log(retrievedConfig.theme); // 'dark'
 * ```
 *
 * @packageDocumentation
 */

// Re-export types
export type {
  D1Meta,
  D1Result,
  D1ExecResult,
  D1Options,
  D1PreparedStatementInterface,
  D1DatabaseInterface
} from './types.js'

// Re-export utilities
export { isSelectQuery } from './utils.js'

// Re-export cache class
export { PreparedStatementCache } from './cache.js'

// Re-export batch executor
export { BatchExecutor } from './batch.js'

// Re-export statement class
export { D1PreparedStatement } from './statement.js'

// Re-export main class
export { D1Database } from './database.js'

// Factory function
import { D1Database } from './database.js'
import type { D1Options } from './types.js'

/**
 * Create a new D1 database instance
 * @param filename Path to SQLite database file or ':memory:' for in-memory
 * @param options.cacheSize Maximum number of cached prepared statements (default: 100)
 *
 * @example
 * ```typescript
 * // Create an in-memory database
 * const memDb = createD1Database(':memory:');
 *
 * // Create a persistent database with custom cache size
 * const persistentDb = createD1Database('./data.sqlite', { cacheSize: 200 });
 * ```
 */
export function createD1Database(filename: string = ':memory:', options?: D1Options): D1Database {
  return new D1Database(filename, options)
}

export default D1Database
