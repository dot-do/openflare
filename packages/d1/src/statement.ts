// @openflare/d1 - D1PreparedStatement implementation

import type Database from 'better-sqlite3'
import type { PreparedStatementCache } from './cache.js'
import type { D1Result, D1PreparedStatementInterface } from './types.js'
import { isSelectQuery } from './utils.js'

/**
 * D1 Prepared Statement implementation
 * Features:
 * - Uses statement cache for improved performance
 * - Optimized parameter binding
 */
export class D1PreparedStatement implements D1PreparedStatementInterface {
  private db: Database.Database
  private sql: string
  private boundValues: unknown[] = []
  private statementCache: PreparedStatementCache

  constructor(db: Database.Database, sql: string, cache: PreparedStatementCache) {
    this.db = db
    this.sql = sql
    this.statementCache = cache
  }

  /**
   * Bind parameters to the statement
   * Supports positional parameters
   */
  bind(...values: unknown[]): D1PreparedStatement {
    this.boundValues = values
    return this
  }

  /**
   * Get first row (or specific column from first row)
   */
  async first<T = unknown>(column?: string): Promise<T | null> {
    try {
      const stmt = this.statementCache.get(this.sql)
      const row = stmt.get(...this.boundValues) as Record<string, unknown> | undefined

      if (!row) {
        return null
      }

      if (column !== undefined) {
        return (row[column] as T) ?? null
      }

      return row as T
    } catch (error) {
      throw error
    }
  }

  /**
   * Run the statement and return result metadata
   * Automatically detects SELECT vs INSERT/UPDATE/DELETE
   */
  async run<T = unknown>(): Promise<D1Result<T>> {
    const startTime = performance.now()
    try {
      const stmt = this.statementCache.get(this.sql)

      // Check if this is a SELECT statement
      if (isSelectQuery(this.sql)) {
        // For SELECT, use all() to get rows and track reads
        const rows = stmt.all(...this.boundValues) as T[]
        const duration = performance.now() - startTime

        return {
          results: rows,
          success: true,
          meta: {
            duration,
            size_after: 0,
            rows_read: rows.length,
            rows_written: 0,
            last_row_id: 0,
            changed_db: false,
            changes: 0
          }
        }
      }

      const info = stmt.run(...this.boundValues)
      const duration = performance.now() - startTime

      return {
        results: [],
        success: true,
        meta: {
          duration,
          size_after: 0,
          rows_read: 0,
          rows_written: info.changes,
          last_row_id: Number(info.lastInsertRowid),
          changed_db: info.changes > 0,
          changes: info.changes
        }
      }
    } catch (error) {
      throw error
    }
  }

  /**
   * Get all rows
   */
  async all<T = unknown>(): Promise<D1Result<T>> {
    const startTime = performance.now()
    try {
      const stmt = this.statementCache.get(this.sql)
      const rows = stmt.all(...this.boundValues) as T[]
      const duration = performance.now() - startTime

      return {
        results: rows,
        success: true,
        meta: {
          duration,
          size_after: 0,
          rows_read: rows.length,
          rows_written: 0,
          last_row_id: 0,
          changed_db: false,
          changes: 0
        }
      }
    } catch (error) {
      throw error
    }
  }

  /**
   * Get all rows as arrays (raw format)
   */
  async raw<T = unknown>(): Promise<T[][]> {
    try {
      const stmt = this.statementCache.get(this.sql)
      stmt.raw(true)
      const rows = stmt.all(...this.boundValues) as T[][]
      stmt.raw(false) // Reset for future uses from cache
      return rows
    } catch (error) {
      throw error
    }
  }

  /**
   * Get the SQL string (for internal use)
   */
  _getSQL(): string {
    return this.sql
  }

  /**
   * Get bound values (for internal use)
   */
  _getBoundValues(): unknown[] {
    return this.boundValues
  }
}
