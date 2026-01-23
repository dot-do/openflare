// @openflare/d1 - Utility functions

/**
 * Detect if a SQL statement is a SELECT query
 * Used to determine whether to use all() or run()
 */
export function isSelectQuery(sql: string): boolean {
  const normalized = sql.trim().toUpperCase()
  return normalized.startsWith('SELECT') ||
         normalized.startsWith('WITH') ||
         normalized.startsWith('PRAGMA') ||
         normalized.startsWith('EXPLAIN')
}
