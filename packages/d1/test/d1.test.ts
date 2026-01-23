import { describe, it, expect, beforeEach } from 'vitest'
import { createD1Database, D1Database } from '../src/index'

/**
 * @openflare/d1 - Tests for D1Database interface compatibility
 *
 * These tests verify that our implementation matches the Cloudflare D1Database interface:
 * - prepare(query) - create a prepared statement
 * - batch(statements) - execute multiple statements in a transaction
 * - exec(query) - execute raw SQL
 * - dump() - export database as SQLite file
 */

describe('@openflare/d1 - D1Database Interface', () => {
  let db: D1Database

  beforeEach(() => {
    try {
      db = createD1Database()
    } catch {
      // Expected to fail in RED phase
    }
  })

  describe('prepare()', () => {
    it('should create a prepared statement', () => {
      db = createD1Database()
      const stmt = db.prepare('SELECT * FROM users')
      expect(stmt).toBeDefined()
      expect(typeof stmt.bind).toBe('function')
      expect(typeof stmt.first).toBe('function')
      expect(typeof stmt.run).toBe('function')
      expect(typeof stmt.all).toBe('function')
      expect(typeof stmt.raw).toBe('function')
    })

    it('should support parameterized queries', () => {
      db = createD1Database()
      const stmt = db.prepare('SELECT * FROM users WHERE id = ?')
      expect(stmt).toBeDefined()
    })

    it('should support named parameters', () => {
      db = createD1Database()
      const stmt = db.prepare('SELECT * FROM users WHERE id = :id')
      expect(stmt).toBeDefined()
    })
  })

  describe('D1PreparedStatement.bind()', () => {
    it('should bind positional parameters', () => {
      db = createD1Database()
      const stmt = db.prepare('SELECT * FROM users WHERE id = ? AND name = ?')
      const bound = stmt.bind(1, 'John')
      expect(bound).toBeDefined()
    })

    it('should return the statement for chaining', () => {
      db = createD1Database()
      const stmt = db.prepare('SELECT * FROM users WHERE id = ?')
      const bound = stmt.bind(1)
      expect(bound).toBe(stmt) // Or a new statement, depending on implementation
    })

    it('should support various data types', () => {
      db = createD1Database()
      const stmt = db.prepare('INSERT INTO data (int_col, text_col, real_col, blob_col, null_col) VALUES (?, ?, ?, ?, ?)')
      const bound = stmt.bind(
        42,                    // integer
        'hello',               // text
        3.14,                  // real
        new Uint8Array([1,2]), // blob
        null                   // null
      )
      expect(bound).toBeDefined()
    })
  })

  describe('D1PreparedStatement.first()', () => {
    it('should return first row as object', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)')
      await db.exec("INSERT INTO users (name) VALUES ('Alice'), ('Bob')")

      const result = await db.prepare('SELECT * FROM users').first()
      expect(result).toEqual({ id: 1, name: 'Alice' })
    })

    it('should return null when no rows match', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)')

      const result = await db.prepare('SELECT * FROM users WHERE id = 999').first()
      expect(result).toBeNull()
    })

    it('should return specific column value', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)')
      await db.exec("INSERT INTO users (name) VALUES ('Alice')")

      const name = await db.prepare('SELECT * FROM users').first('name')
      expect(name).toBe('Alice')
    })

    it('should return null for missing column value', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)')

      const result = await db.prepare('SELECT * FROM users WHERE id = 999').first('name')
      expect(result).toBeNull()
    })

    it('should work with bound parameters', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)')
      await db.exec("INSERT INTO users (name) VALUES ('Alice'), ('Bob')")

      const result = await db.prepare('SELECT * FROM users WHERE id = ?').bind(2).first()
      expect(result).toEqual({ id: 2, name: 'Bob' })
    })
  })

  describe('D1PreparedStatement.run()', () => {
    it('should execute INSERT and return result', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)')

      const result = await db.prepare("INSERT INTO users (name) VALUES (?)").bind('Charlie').run()

      expect(result.success).toBe(true)
      expect(result.meta.changes).toBe(1)
      expect(result.meta.last_row_id).toBe(1)
      expect(result.meta.changed_db).toBe(true)
    })

    it('should execute UPDATE and return affected rows', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)')
      await db.exec("INSERT INTO users (name) VALUES ('Alice'), ('Bob')")

      const result = await db.prepare("UPDATE users SET name = 'Updated'").run()

      expect(result.success).toBe(true)
      expect(result.meta.changes).toBe(2)
    })

    it('should execute DELETE and return affected rows', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)')
      await db.exec("INSERT INTO users (name) VALUES ('Alice'), ('Bob')")

      const result = await db.prepare('DELETE FROM users WHERE id = ?').bind(1).run()

      expect(result.success).toBe(true)
      expect(result.meta.changes).toBe(1)
    })

    it('should include duration in meta', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE test (id INTEGER)')

      const result = await db.prepare('INSERT INTO test VALUES (1)').run()

      expect(result.meta.duration).toBeGreaterThanOrEqual(0)
    })

    it('should include rows_read and rows_written in meta', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)')
      await db.exec("INSERT INTO users (name) VALUES ('Alice')")

      const result = await db.prepare('SELECT * FROM users').run()

      expect(result.meta.rows_read).toBeGreaterThanOrEqual(1)
      expect(typeof result.meta.rows_written).toBe('number')
    })
  })

  describe('D1PreparedStatement.all()', () => {
    it('should return all rows', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)')
      await db.exec("INSERT INTO users (name) VALUES ('Alice'), ('Bob'), ('Charlie')")

      const result = await db.prepare('SELECT * FROM users').all()

      expect(result.success).toBe(true)
      expect(result.results.length).toBe(3)
      expect(result.results[0]).toEqual({ id: 1, name: 'Alice' })
      expect(result.results[1]).toEqual({ id: 2, name: 'Bob' })
      expect(result.results[2]).toEqual({ id: 3, name: 'Charlie' })
    })

    it('should return empty array when no rows match', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)')

      const result = await db.prepare('SELECT * FROM users').all()

      expect(result.success).toBe(true)
      expect(result.results).toEqual([])
    })

    it('should include meta information', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)')
      await db.exec("INSERT INTO users (name) VALUES ('Alice')")

      const result = await db.prepare('SELECT * FROM users').all()

      expect(result.meta).toBeDefined()
      expect(typeof result.meta.duration).toBe('number')
      expect(typeof result.meta.rows_read).toBe('number')
    })

    it('should work with bound parameters', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, active INTEGER)')
      await db.exec("INSERT INTO users (name, active) VALUES ('Alice', 1), ('Bob', 0), ('Charlie', 1)")

      const result = await db.prepare('SELECT * FROM users WHERE active = ?').bind(1).all()

      expect(result.results.length).toBe(2)
    })
  })

  describe('D1PreparedStatement.raw()', () => {
    it('should return rows as arrays', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)')
      await db.exec("INSERT INTO users (name) VALUES ('Alice'), ('Bob')")

      const result = await db.prepare('SELECT id, name FROM users').raw()

      expect(result).toEqual([
        [1, 'Alice'],
        [2, 'Bob']
      ])
    })

    it('should return empty array when no rows', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)')

      const result = await db.prepare('SELECT * FROM users').raw()

      expect(result).toEqual([])
    })

    it('should preserve column order', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE data (a TEXT, b TEXT, c TEXT)')
      await db.exec("INSERT INTO data VALUES ('1', '2', '3')")

      const result = await db.prepare('SELECT c, a, b FROM data').raw()

      expect(result[0]).toEqual(['3', '1', '2'])
    })
  })

  describe('batch()', () => {
    it('should execute multiple statements atomically', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)')

      const results = await db.batch([
        db.prepare("INSERT INTO users (name) VALUES ('Alice')"),
        db.prepare("INSERT INTO users (name) VALUES ('Bob')"),
        db.prepare('SELECT * FROM users')
      ])

      expect(results.length).toBe(3)
      expect(results[0].success).toBe(true)
      expect(results[1].success).toBe(true)
      expect(results[2].results.length).toBe(2)
    })

    it('should rollback on failure', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT UNIQUE)')
      await db.exec("INSERT INTO users (name) VALUES ('Alice')")

      try {
        await db.batch([
          db.prepare("INSERT INTO users (name) VALUES ('Bob')"),
          db.prepare("INSERT INTO users (name) VALUES ('Alice')") // Duplicate, should fail
        ])
      } catch {
        // Expected
      }

      // Bob should not exist due to rollback
      const result = await db.prepare("SELECT * FROM users WHERE name = 'Bob'").first()
      expect(result).toBeNull()
    })

    it('should support bound statements', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)')

      const results = await db.batch([
        db.prepare('INSERT INTO users (name) VALUES (?)').bind('Alice'),
        db.prepare('INSERT INTO users (name) VALUES (?)').bind('Bob')
      ])

      expect(results[0].success).toBe(true)
      expect(results[1].success).toBe(true)
    })

    it('should return results for all statements', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE counter (value INTEGER)')
      await db.exec('INSERT INTO counter VALUES (0)')

      const results = await db.batch([
        db.prepare('UPDATE counter SET value = value + 1'),
        db.prepare('UPDATE counter SET value = value + 1'),
        db.prepare('SELECT value FROM counter')
      ])

      expect(results[2].results[0]).toEqual({ value: 2 })
    })
  })

  describe('exec()', () => {
    it('should execute raw SQL', async () => {
      db = createD1Database()
      const result = await db.exec('CREATE TABLE test (id INTEGER)')

      expect(result.count).toBeGreaterThanOrEqual(1)
      expect(typeof result.duration).toBe('number')
    })

    it('should execute multiple statements', async () => {
      db = createD1Database()
      const result = await db.exec(`
        CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT);
        INSERT INTO users (name) VALUES ('Alice');
        INSERT INTO users (name) VALUES ('Bob');
      `)

      expect(result.count).toBe(3)
    })

    it('should report duration', async () => {
      db = createD1Database()
      const result = await db.exec('SELECT 1')

      expect(result.duration).toBeGreaterThanOrEqual(0)
    })

    it('should throw on invalid SQL', async () => {
      db = createD1Database()
      await expect(db.exec('INVALID SQL STATEMENT')).rejects.toThrow()
    })

    it('should support complex DDL', async () => {
      db = createD1Database()
      const result = await db.exec(`
        CREATE TABLE users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          email TEXT UNIQUE,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX idx_users_email ON users(email);
      `)

      expect(result.count).toBe(2)
    })
  })

  describe('dump()', () => {
    it('should return database as ArrayBuffer', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE test (id INTEGER)')
      await db.exec('INSERT INTO test VALUES (1), (2), (3)')

      const dump = await db.dump()

      expect(dump).toBeInstanceOf(ArrayBuffer)
      expect(dump.byteLength).toBeGreaterThan(0)
    })

    it('should return valid SQLite format', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE test (id INTEGER)')

      const dump = await db.dump()
      const view = new Uint8Array(dump)

      // SQLite files start with "SQLite format 3\0"
      const header = String.fromCharCode(...view.slice(0, 16))
      expect(header).toContain('SQLite format 3')
    })

    it('should include all data', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)')
      await db.exec("INSERT INTO users (name) VALUES ('Alice'), ('Bob')")

      const dump = await db.dump()

      // The dump should be large enough to contain the data
      expect(dump.byteLength).toBeGreaterThan(100)
    })
  })

  describe('Error handling', () => {
    it('should handle constraint violations', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT UNIQUE)')
      await db.exec("INSERT INTO users (email) VALUES ('test@example.com')")

      await expect(
        db.prepare("INSERT INTO users (email) VALUES ('test@example.com')").run()
      ).rejects.toThrow()
    })

    it('should handle missing tables', async () => {
      db = createD1Database()
      await expect(
        db.prepare('SELECT * FROM nonexistent_table').all()
      ).rejects.toThrow()
    })

    it('should handle type mismatches gracefully', async () => {
      db = createD1Database()
      await db.exec('CREATE TABLE numbers (value INTEGER)')

      // SQLite is dynamically typed, so this might succeed
      const result = await db.prepare("INSERT INTO numbers VALUES ('not a number')").run()
      expect(result.success).toBe(true)
    })
  })

  describe('Type safety', () => {
    it('should support typed results', async () => {
      interface User {
        id: number
        name: string
        email: string
      }

      db = createD1Database()
      await db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, email TEXT)')
      await db.exec("INSERT INTO users (name, email) VALUES ('Alice', 'alice@example.com')")

      const result = await db.prepare('SELECT * FROM users').all<User>()
      const user = result.results[0]

      expect(user.id).toBe(1)
      expect(user.name).toBe('Alice')
      expect(user.email).toBe('alice@example.com')
    })

    it('should support typed first()', async () => {
      interface User {
        id: number
        name: string
      }

      db = createD1Database()
      await db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)')
      await db.exec("INSERT INTO users (name) VALUES ('Alice')")

      const user = await db.prepare('SELECT * FROM users').first<User>()

      expect(user?.id).toBe(1)
      expect(user?.name).toBe('Alice')
    })
  })
})
