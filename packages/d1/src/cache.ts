// @openflare/d1 - Prepared Statement Cache

import type Database from 'better-sqlite3'
import type { PreparedStatementCacheEntry } from './types.js'

/**
 * PreparedStatementCache provides caching for prepared statements
 * Improves performance for frequently executed queries
 */
export class PreparedStatementCache {
  private cache: Map<string, PreparedStatementCacheEntry> = new Map()
  private readonly maxSize: number
  private readonly db: Database.Database

  constructor(db: Database.Database, maxSize: number = 100) {
    this.db = db
    this.maxSize = maxSize
  }

  /**
   * Get or create a prepared statement for the given SQL
   */
  get(sql: string): Database.Statement {
    const entry = this.cache.get(sql)

    if (entry) {
      // Update usage stats and move to end (most recently used)
      entry.lastUsed = Date.now()
      entry.useCount++

      // Re-insert to maintain LRU order
      this.cache.delete(sql)
      this.cache.set(sql, entry)

      return entry.statement
    }

    // Create new statement
    const statement = this.db.prepare(sql)

    // Evict oldest entries if at capacity
    while (this.cache.size >= this.maxSize) {
      const oldest = this.cache.keys().next().value
      if (oldest) {
        this.cache.delete(oldest)
      }
    }

    // Add to cache
    this.cache.set(sql, {
      statement,
      lastUsed: Date.now(),
      useCount: 1
    })

    return statement
  }

  /**
   * Clear all cached statements
   */
  clear(): void {
    this.cache.clear()
  }

  /**
   * Get cache statistics
   */
  stats(): { size: number; maxSize: number; entries: { sql: string; useCount: number }[] } {
    return {
      size: this.cache.size,
      maxSize: this.maxSize,
      entries: Array.from(this.cache.entries()).map(([sql, entry]) => ({
        sql: sql.slice(0, 50) + (sql.length > 50 ? '...' : ''),
        useCount: entry.useCount
      }))
    }
  }
}
