// @openflare/d1 - D1Database implementation

import Database from 'better-sqlite3'
import { PreparedStatementCache } from './cache.js'
import { BatchExecutor } from './batch.js'
import { D1PreparedStatement } from './statement.js'
import type { D1Result, D1ExecResult, D1Options, D1DatabaseInterface } from './types.js'

/**
 * D1Database implementation using better-sqlite3
 * Features:
 * - Prepared statement caching for improved performance
 * - Optimized batch execution
 * - Full D1 API compatibility
 */
export class D1Database implements D1DatabaseInterface {
  private db: Database.Database
  private statementCache: PreparedStatementCache
  private batchExecutor: BatchExecutor

  constructor(filename: string = ':memory:', options?: D1Options) {
    this.db = new Database(filename)
    this.statementCache = new PreparedStatementCache(this.db, options?.cacheSize ?? 100)
    this.batchExecutor = new BatchExecutor(this.db, this.statementCache)
  }

  /**
   * Prepare a SQL statement
   * Uses internal caching for frequently used queries
   */
  prepare(query: string): D1PreparedStatement {
    return new D1PreparedStatement(this.db, query, this.statementCache)
  }

  /**
   * Execute multiple statements in a transaction (batch)
   * Uses optimized batch executor for better performance
   */
  async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
    try {
      return this.batchExecutor.execute<T>(statements)
    } catch (error) {
      // Transaction is automatically rolled back on error
      throw error
    }
  }

  /**
   * Execute raw SQL (can contain multiple statements)
   * Note: Does not use statement cache as these are typically one-off operations
   */
  async exec(query: string): Promise<D1ExecResult> {
    const startTime = performance.now()
    let count = 0

    // Split by semicolons but handle edge cases
    const statements = query
      .split(';')
      .map(s => s.trim())
      .filter(s => s.length > 0)

    for (const sql of statements) {
      try {
        this.db.exec(sql)
        count++
      } catch (error) {
        throw error
      }
    }

    const duration = performance.now() - startTime

    return {
      count,
      duration
    }
  }

  /**
   * Dump the database as an ArrayBuffer (SQLite file format)
   */
  async dump(): Promise<ArrayBuffer> {
    const buffer = this.db.serialize()
    return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer
  }

  /**
   * Close the database connection
   * Also clears the statement cache
   */
  close(): void {
    this.statementCache.clear()
    this.db.close()
  }

  /**
   * Get statement cache statistics (for monitoring)
   */
  getCacheStats(): { size: number; maxSize: number; entries: { sql: string; useCount: number }[] } {
    return this.statementCache.stats()
  }

  /**
   * Clear the prepared statement cache
   * Useful when schema changes invalidate cached statements
   */
  clearCache(): void {
    this.statementCache.clear()
  }
}
