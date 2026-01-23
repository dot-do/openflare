// @openflare/d1 - Type definitions

import type Database from 'better-sqlite3'

/**
 * D1 metadata for query results
 */
export interface D1Meta {
  duration: number
  size_after: number
  rows_read: number
  rows_written: number
  last_row_id: number
  changed_db: boolean
  changes: number
}

/**
 * D1 query result
 */
export interface D1Result<T = unknown> {
  results: T[]
  success: boolean
  meta: D1Meta
  error?: string
}

/**
 * D1 exec result
 */
export interface D1ExecResult {
  count: number
  duration: number
}

/**
 * D1 Database options
 */
export interface D1Options {
  cacheSize?: number
}

/**
 * LRU cache entry for prepared statements
 */
export interface PreparedStatementCacheEntry {
  statement: Database.Statement
  lastUsed: number
  useCount: number
}

/**
 * D1PreparedStatement interface - Cloudflare Workers compatible
 */
export interface D1PreparedStatementInterface {
  bind(...values: unknown[]): D1PreparedStatementInterface
  first<T = unknown>(column?: string): Promise<T | null>
  run<T = unknown>(): Promise<D1Result<T>>
  all<T = unknown>(): Promise<D1Result<T>>
  raw<T = unknown>(): Promise<T[][]>
}

/**
 * D1Database interface - Cloudflare Workers compatible
 */
export interface D1DatabaseInterface {
  prepare(query: string): D1PreparedStatementInterface
  batch<T = unknown>(statements: D1PreparedStatementInterface[]): Promise<D1Result<T>[]>
  exec(query: string): Promise<D1ExecResult>
  dump(): Promise<ArrayBuffer>
}
