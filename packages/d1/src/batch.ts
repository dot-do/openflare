// @openflare/d1 - Batch Executor

import type Database from 'better-sqlite3'
import type { PreparedStatementCache } from './cache.js'
import type { D1PreparedStatement } from './statement.js'
import type { D1Result } from './types.js'
import { isSelectQuery } from './utils.js'

/**
 * BatchExecutor handles efficient batch execution of statements
 * Features:
 * - Single transaction wrapping for atomicity
 * - Optimized statement preparation
 */
export class BatchExecutor {
  private db: Database.Database
  private statementCache: PreparedStatementCache

  constructor(db: Database.Database, cache: PreparedStatementCache) {
    this.db = db
    this.statementCache = cache
  }

  /**
   * Execute multiple statements in a single transaction
   * Returns results for all statements
   */
  execute<T = unknown>(statements: D1PreparedStatement[]): D1Result<T>[] {
    const results: D1Result<T>[] = []

    // Pre-collect SQL and bound values to avoid accessing during transaction
    const statementsData = statements.map(stmt => ({
      sql: stmt._getSQL(),
      boundValues: stmt._getBoundValues()
    }))

    // Create and execute transaction
    const transaction = this.db.transaction(() => {
      for (const { sql, boundValues } of statementsData) {
        const startTime = performance.now()
        const preparedStmt = this.statementCache.get(sql)

        if (isSelectQuery(sql)) {
          const rows = preparedStmt.all(...boundValues) as T[]
          const duration = performance.now() - startTime
          results.push({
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
          })
        } else {
          const info = preparedStmt.run(...boundValues)
          const duration = performance.now() - startTime
          results.push({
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
          })
        }
      }
    })

    // Execute the transaction
    transaction()
    return results
  }
}
