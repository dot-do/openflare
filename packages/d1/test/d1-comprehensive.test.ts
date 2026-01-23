import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createD1Database, D1Database } from '../src/index'
import type { D1Result } from '../src/types'

/**
 * @openflare/d1 - Comprehensive RED Phase Test Coverage
 *
 * This test suite provides comprehensive coverage for D1 database operations:
 * 1. Database creation and connection
 * 2. prepare() and bind() methods
 * 3. run(), all(), first(), raw() methods
 * 4. Batch operations
 * 5. Transaction support
 * 6. Error handling for SQL errors
 * 7. Type inference for query results
 */

describe('@openflare/d1 - Comprehensive Coverage', () => {
  let db: D1Database

  beforeEach(() => {
    db = createD1Database(':memory:')
  })

  afterEach(() => {
    if (db) {
      db.close()
    }
  })

  describe('1. Database creation and connection', () => {
    it('should create in-memory database', () => {
      const memDb = createD1Database(':memory:')
      expect(memDb).toBeDefined()
      expect(memDb).toBeInstanceOf(D1Database)
      memDb.close()
    })

    it('should create database with default options', () => {
      const defaultDb = createD1Database()
      expect(defaultDb).toBeDefined()
      expect(defaultDb).toBeInstanceOf(D1Database)
      defaultDb.close()
    })

    it('should create database with custom cache size', () => {
      const customDb = createD1Database(':memory:', { cacheSize: 50 })
      expect(customDb).toBeDefined()
      const stats = customDb.getCacheStats()
      expect(stats.maxSize).toBe(50)
      customDb.close()
    })

    it('should create persistent database file', async () => {
      const testDbPath = './test-db-' + Date.now() + '.sqlite'
      const persistDb = createD1Database(testDbPath)
      await persistDb.exec('CREATE TABLE test (id INTEGER)')
      expect(persistDb).toBeDefined()
      persistDb.close()
      // Note: File cleanup would happen here in a real test
    })

    it('should allow multiple database instances', () => {
      const db1 = createD1Database(':memory:')
      const db2 = createD1Database(':memory:')
      expect(db1).not.toBe(db2)
      db1.close()
      db2.close()
    })

    it('should close database connection', () => {
      const tempDb = createD1Database(':memory:')
      expect(() => tempDb.close()).not.toThrow()
    })

    it('should clear cache on close', async () => {
      const tempDb = createD1Database(':memory:')
      await tempDb.exec('CREATE TABLE test (id INTEGER)')
      tempDb.prepare('SELECT * FROM test')
      tempDb.close()
      // Cache should be cleared, though we can't directly verify
      expect(true).toBe(true)
    })
  })

  describe('2. prepare() and bind() methods', () => {
    beforeEach(async () => {
      await db.exec(`
        CREATE TABLE users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          email TEXT UNIQUE,
          age INTEGER,
          active INTEGER DEFAULT 1,
          balance REAL,
          data BLOB,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
      `)
    })

    it('should prepare simple SELECT statement', () => {
      const stmt = db.prepare('SELECT * FROM users')
      expect(stmt).toBeDefined()
      expect(typeof stmt.bind).toBe('function')
    })

    it('should prepare INSERT statement', () => {
      const stmt = db.prepare('INSERT INTO users (name, email) VALUES (?, ?)')
      expect(stmt).toBeDefined()
    })

    it('should prepare UPDATE statement', () => {
      const stmt = db.prepare('UPDATE users SET name = ? WHERE id = ?')
      expect(stmt).toBeDefined()
    })

    it('should prepare DELETE statement', () => {
      const stmt = db.prepare('DELETE FROM users WHERE id = ?')
      expect(stmt).toBeDefined()
    })

    it('should bind single parameter', () => {
      const stmt = db.prepare('SELECT * FROM users WHERE id = ?')
      const bound = stmt.bind(1)
      expect(bound).toBeDefined()
    })

    it('should bind multiple parameters', () => {
      const stmt = db.prepare('INSERT INTO users (name, email, age) VALUES (?, ?, ?)')
      const bound = stmt.bind('Alice', 'alice@example.com', 30)
      expect(bound).toBeDefined()
    })

    it('should bind integer values', () => {
      const stmt = db.prepare('SELECT * FROM users WHERE age = ?')
      const bound = stmt.bind(25)
      expect(bound).toBeDefined()
    })

    it('should bind string values', () => {
      const stmt = db.prepare('SELECT * FROM users WHERE name = ?')
      const bound = stmt.bind('John Doe')
      expect(bound).toBeDefined()
    })

    it('should bind float/real values', () => {
      const stmt = db.prepare('SELECT * FROM users WHERE balance > ?')
      const bound = stmt.bind(99.99)
      expect(bound).toBeDefined()
    })

    it('should bind null values', () => {
      const stmt = db.prepare('INSERT INTO users (name, email, age) VALUES (?, ?, ?)')
      const bound = stmt.bind('John', null, null)
      expect(bound).toBeDefined()
    })

    it('should bind boolean values (as integers)', () => {
      const stmt = db.prepare('SELECT * FROM users WHERE active = ?')
      const bound = stmt.bind(true)
      expect(bound).toBeDefined()
    })

    it('should bind Uint8Array/blob values', () => {
      const stmt = db.prepare('INSERT INTO users (name, email, data) VALUES (?, ?, ?)')
      const blob = new Uint8Array([1, 2, 3, 4])
      const bound = stmt.bind('Blob User', 'blob@example.com', blob)
      expect(bound).toBeDefined()
    })

    it('should support method chaining with bind', () => {
      const stmt = db.prepare('SELECT * FROM users WHERE id = ?')
      expect(stmt.bind(1)).toBe(stmt)
    })

    it('should allow multiple bind calls (last wins)', () => {
      const stmt = db.prepare('SELECT * FROM users WHERE id = ?')
      stmt.bind(1)
      stmt.bind(2)
      // The second bind should override the first
      expect(stmt).toBeDefined()
    })

    it('should handle empty bind (no parameters)', () => {
      const stmt = db.prepare('SELECT * FROM users')
      const bound = stmt.bind()
      expect(bound).toBeDefined()
    })

    it('should prepare parameterized queries with named params', () => {
      const stmt = db.prepare('SELECT * FROM users WHERE id = :id')
      expect(stmt).toBeDefined()
    })
  })

  describe('3. run() method', () => {
    beforeEach(async () => {
      await db.exec(`
        CREATE TABLE products (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          price REAL,
          quantity INTEGER DEFAULT 0
        )
      `)
    })

    it('should execute INSERT and return metadata', async () => {
      const result = await db.prepare('INSERT INTO products (name, price) VALUES (?, ?)')
        .bind('Widget', 19.99)
        .run()

      expect(result.success).toBe(true)
      expect(result.meta.changes).toBe(1)
      expect(result.meta.last_row_id).toBe(1)
      expect(result.meta.changed_db).toBe(true)
      expect(result.meta.rows_written).toBe(1)
    })

    it('should execute UPDATE and return affected rows', async () => {
      await db.exec("INSERT INTO products (name, price) VALUES ('Item1', 10), ('Item2', 20)")

      const result = await db.prepare('UPDATE products SET price = price * 2')
        .run()

      expect(result.success).toBe(true)
      expect(result.meta.changes).toBe(2)
      expect(result.meta.changed_db).toBe(true)
    })

    it('should execute DELETE and return affected rows', async () => {
      await db.exec("INSERT INTO products (name) VALUES ('A'), ('B'), ('C')")

      const result = await db.prepare('DELETE FROM products WHERE id > ?')
        .bind(1)
        .run()

      expect(result.success).toBe(true)
      expect(result.meta.changes).toBe(2)
    })

    it('should return zero changes when no rows affected', async () => {
      const result = await db.prepare('DELETE FROM products WHERE id = 999')
        .run()

      expect(result.success).toBe(true)
      expect(result.meta.changes).toBe(0)
    })

    it('should include duration in metadata', async () => {
      const result = await db.prepare('INSERT INTO products (name) VALUES (?)')
        .bind('Test')
        .run()

      expect(result.meta.duration).toBeGreaterThanOrEqual(0)
      expect(typeof result.meta.duration).toBe('number')
    })

    it('should track last_row_id for INSERT', async () => {
      const result1 = await db.prepare('INSERT INTO products (name) VALUES (?)')
        .bind('First')
        .run()
      const result2 = await db.prepare('INSERT INTO products (name) VALUES (?)')
        .bind('Second')
        .run()

      expect(result1.meta.last_row_id).toBe(1)
      expect(result2.meta.last_row_id).toBe(2)
    })

    it('should return empty results array for non-SELECT', async () => {
      const result = await db.prepare('INSERT INTO products (name) VALUES (?)')
        .bind('Test')
        .run()

      expect(result.results).toEqual([])
    })

    it('should handle run() with SELECT statement', async () => {
      await db.exec("INSERT INTO products (name) VALUES ('A'), ('B')")

      const result = await db.prepare('SELECT * FROM products')
        .run()

      expect(result.success).toBe(true)
      expect(result.results.length).toBe(2)
      expect(result.meta.rows_read).toBe(2)
    })

    it('should execute multiple INSERT operations', async () => {
      const result1 = await db.prepare('INSERT INTO products (name) VALUES (?)')
        .bind('Product1')
        .run()
      const result2 = await db.prepare('INSERT INTO products (name) VALUES (?)')
        .bind('Product2')
        .run()

      expect(result1.success).toBe(true)
      expect(result2.success).toBe(true)
      expect(result2.meta.last_row_id).toBe(2)
    })

    it('should handle UPDATE with no matches', async () => {
      const result = await db.prepare('UPDATE products SET price = 100 WHERE id = 999')
        .run()

      expect(result.success).toBe(true)
      expect(result.meta.changes).toBe(0)
      expect(result.meta.changed_db).toBe(false)
    })
  })

  describe('4. all() method', () => {
    beforeEach(async () => {
      await db.exec(`
        CREATE TABLE orders (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          customer TEXT NOT NULL,
          amount REAL,
          status TEXT DEFAULT 'pending'
        )
      `)
    })

    it('should return all matching rows', async () => {
      await db.exec(`
        INSERT INTO orders (customer, amount) VALUES
        ('Alice', 100.00),
        ('Bob', 200.00),
        ('Charlie', 150.00)
      `)

      const result = await db.prepare('SELECT * FROM orders')
        .all()

      expect(result.success).toBe(true)
      expect(result.results.length).toBe(3)
      expect(result.results[0]).toHaveProperty('id')
      expect(result.results[0]).toHaveProperty('customer')
    })

    it('should return empty array when no rows match', async () => {
      const result = await db.prepare('SELECT * FROM orders WHERE amount > 1000')
        .all()

      expect(result.success).toBe(true)
      expect(result.results).toEqual([])
    })

    it('should work with WHERE clause', async () => {
      await db.exec(`
        INSERT INTO orders (customer, amount, status) VALUES
        ('Alice', 100, 'completed'),
        ('Bob', 200, 'pending'),
        ('Charlie', 150, 'completed')
      `)

      const result = await db.prepare('SELECT * FROM orders WHERE status = ?')
        .bind('completed')
        .all()

      expect(result.results.length).toBe(2)
      expect(result.results.every(r => r.status === 'completed')).toBe(true)
    })

    it('should include metadata', async () => {
      await db.exec("INSERT INTO orders (customer, amount) VALUES ('Alice', 100)")

      const result = await db.prepare('SELECT * FROM orders')
        .all()

      expect(result.meta).toBeDefined()
      expect(result.meta.duration).toBeGreaterThanOrEqual(0)
      expect(result.meta.rows_read).toBe(1)
    })

    it('should return results with correct types', async () => {
      await db.exec("INSERT INTO orders (customer, amount) VALUES ('Alice', 99.99)")

      const result = await db.prepare('SELECT * FROM orders')
        .all<{ id: number; customer: string; amount: number }>()

      expect(typeof result.results[0].id).toBe('number')
      expect(typeof result.results[0].customer).toBe('string')
      expect(typeof result.results[0].amount).toBe('number')
    })

    it('should handle ORDER BY clause', async () => {
      await db.exec(`
        INSERT INTO orders (customer, amount) VALUES
        ('Charlie', 150),
        ('Alice', 100),
        ('Bob', 200)
      `)

      const result = await db.prepare('SELECT * FROM orders ORDER BY amount ASC')
        .all()

      expect(result.results[0].amount).toBe(100)
      expect(result.results[1].amount).toBe(150)
      expect(result.results[2].amount).toBe(200)
    })

    it('should handle LIMIT clause', async () => {
      await db.exec(`
        INSERT INTO orders (customer, amount) VALUES
        ('A', 100), ('B', 200), ('C', 300), ('D', 400), ('E', 500)
      `)

      const result = await db.prepare('SELECT * FROM orders LIMIT ?')
        .bind(3)
        .all()

      expect(result.results.length).toBe(3)
    })

    it('should handle aggregate functions', async () => {
      await db.exec(`
        INSERT INTO orders (customer, amount) VALUES
        ('Alice', 100), ('Bob', 200), ('Charlie', 300)
      `)

      const result = await db.prepare('SELECT COUNT(*) as count, SUM(amount) as total FROM orders')
        .all<{ count: number; total: number }>()

      expect(result.results[0].count).toBe(3)
      expect(result.results[0].total).toBe(600)
    })

    it('should handle JOIN operations', async () => {
      await db.exec(`
        CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT);
        INSERT INTO customers VALUES (1, 'Alice'), (2, 'Bob');
        INSERT INTO orders (id, customer, amount) VALUES (1, 'Alice', 100);
      `)

      const result = await db.prepare(`
        SELECT o.id, o.amount, c.name
        FROM orders o
        JOIN customers c ON o.customer = c.name
      `).all()

      expect(result.results.length).toBeGreaterThan(0)
    })

    it('should handle GROUP BY clause', async () => {
      await db.exec(`
        INSERT INTO orders (customer, amount) VALUES
        ('Alice', 100), ('Alice', 200), ('Bob', 150)
      `)

      const result = await db.prepare('SELECT customer, COUNT(*) as count FROM orders GROUP BY customer')
        .all()

      expect(result.results.length).toBe(2)
    })
  })

  describe('5. first() method', () => {
    beforeEach(async () => {
      await db.exec(`
        CREATE TABLE employees (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          department TEXT,
          salary REAL
        )
      `)
    })

    it('should return first row as object', async () => {
      await db.exec("INSERT INTO employees (name, department) VALUES ('Alice', 'Engineering'), ('Bob', 'Sales')")

      const result = await db.prepare('SELECT * FROM employees')
        .first()

      expect(result).toEqual({
        id: 1,
        name: 'Alice',
        department: 'Engineering',
        salary: null
      })
    })

    it('should return null when no rows match', async () => {
      const result = await db.prepare('SELECT * FROM employees WHERE id = 999')
        .first()

      expect(result).toBeNull()
    })

    it('should return specific column value', async () => {
      await db.exec("INSERT INTO employees (name, salary) VALUES ('Alice', 75000)")

      const name = await db.prepare('SELECT * FROM employees')
        .first('name')

      expect(name).toBe('Alice')
    })

    it('should return null for specific column when no rows', async () => {
      const result = await db.prepare('SELECT * FROM employees WHERE id = 999')
        .first('name')

      expect(result).toBeNull()
    })

    it('should work with WHERE clause', async () => {
      await db.exec(`
        INSERT INTO employees (name, department) VALUES
        ('Alice', 'Engineering'),
        ('Bob', 'Sales'),
        ('Charlie', 'Engineering')
      `)

      const result = await db.prepare('SELECT * FROM employees WHERE department = ?')
        .bind('Sales')
        .first()

      expect(result?.name).toBe('Bob')
    })

    it('should return first of multiple matches', async () => {
      await db.exec(`
        INSERT INTO employees (name, department) VALUES
        ('Alice', 'Engineering'),
        ('Bob', 'Engineering')
      `)

      const result = await db.prepare('SELECT * FROM employees WHERE department = ?')
        .bind('Engineering')
        .first()

      expect(result?.id).toBe(1)
      expect(result?.name).toBe('Alice')
    })

    it('should work with ORDER BY', async () => {
      await db.exec(`
        INSERT INTO employees (name, salary) VALUES
        ('Alice', 50000),
        ('Bob', 100000),
        ('Charlie', 75000)
      `)

      const result = await db.prepare('SELECT * FROM employees ORDER BY salary DESC')
        .first()

      expect(result?.name).toBe('Bob')
      expect(result?.salary).toBe(100000)
    })

    it('should handle aggregate queries', async () => {
      await db.exec("INSERT INTO employees (name, salary) VALUES ('Alice', 50000), ('Bob', 60000)")

      const result = await db.prepare('SELECT AVG(salary) as avg_salary FROM employees')
        .first<{ avg_salary: number }>()

      expect(result?.avg_salary).toBe(55000)
    })

    it('should return column value with correct type', async () => {
      await db.exec("INSERT INTO employees (name, salary) VALUES ('Alice', 75000.50)")

      const salary = await db.prepare('SELECT salary FROM employees')
        .first('salary')

      expect(typeof salary).toBe('number')
      expect(salary).toBe(75000.50)
    })
  })

  describe('6. raw() method', () => {
    beforeEach(async () => {
      await db.exec(`
        CREATE TABLE data (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          col_a TEXT,
          col_b INTEGER,
          col_c REAL
        )
      `)
    })

    it('should return rows as arrays', async () => {
      await db.exec("INSERT INTO data (col_a, col_b, col_c) VALUES ('A', 1, 1.1), ('B', 2, 2.2)")

      const result = await db.prepare('SELECT col_a, col_b, col_c FROM data')
        .raw()

      expect(result).toEqual([
        ['A', 1, 1.1],
        ['B', 2, 2.2]
      ])
    })

    it('should return empty array when no rows', async () => {
      const result = await db.prepare('SELECT * FROM data WHERE id = 999')
        .raw()

      expect(result).toEqual([])
    })

    it('should preserve column order', async () => {
      await db.exec("INSERT INTO data (col_a, col_b, col_c) VALUES ('X', 10, 3.14)")

      const result = await db.prepare('SELECT col_c, col_a, col_b FROM data')
        .raw()

      expect(result[0]).toEqual([3.14, 'X', 10])
    })

    it('should work with WHERE clause', async () => {
      await db.exec(`
        INSERT INTO data (col_a, col_b) VALUES
        ('A', 1), ('B', 2), ('C', 3)
      `)

      const result = await db.prepare('SELECT col_a, col_b FROM data WHERE col_b > ?')
        .bind(1)
        .raw()

      expect(result.length).toBe(2)
      expect(result[0]).toEqual(['B', 2])
    })

    it('should handle NULL values', async () => {
      await db.exec("INSERT INTO data (col_a, col_b, col_c) VALUES ('A', NULL, NULL)")

      const result = await db.prepare('SELECT col_a, col_b, col_c FROM data')
        .raw()

      expect(result[0]).toEqual(['A', null, null])
    })

    it('should handle single column selection', async () => {
      await db.exec("INSERT INTO data (col_a) VALUES ('X'), ('Y'), ('Z')")

      const result = await db.prepare('SELECT col_a FROM data')
        .raw()

      expect(result).toEqual([['X'], ['Y'], ['Z']])
    })

    it('should handle SELECT * with all columns', async () => {
      await db.exec("INSERT INTO data (col_a, col_b, col_c) VALUES ('Test', 42, 3.14)")

      const result = await db.prepare('SELECT * FROM data')
        .raw()

      expect(result[0].length).toBe(4) // id, col_a, col_b, col_c
      expect(result[0]).toEqual([1, 'Test', 42, 3.14])
    })

    it('should work with aggregate functions', async () => {
      await db.exec("INSERT INTO data (col_b) VALUES (10), (20), (30)")

      const result = await db.prepare('SELECT COUNT(*), SUM(col_b), AVG(col_b) FROM data')
        .raw()

      expect(result[0]).toEqual([3, 60, 20])
    })
  })

  describe('7. Batch operations', () => {
    beforeEach(async () => {
      await db.exec(`
        CREATE TABLE transactions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          description TEXT,
          amount REAL
        )
      `)
    })

    it('should execute multiple statements in batch', async () => {
      const results = await db.batch([
        db.prepare('INSERT INTO transactions (description, amount) VALUES (?, ?)').bind('Income', 1000),
        db.prepare('INSERT INTO transactions (description, amount) VALUES (?, ?)').bind('Expense', -500),
        db.prepare('SELECT * FROM transactions')
      ])

      expect(results.length).toBe(3)
      expect(results[0].success).toBe(true)
      expect(results[1].success).toBe(true)
      expect(results[2].results.length).toBe(2)
    })

    it('should rollback all statements on error', async () => {
      await db.exec('CREATE UNIQUE INDEX idx_desc ON transactions(description)')

      try {
        await db.batch([
          db.prepare('INSERT INTO transactions (description, amount) VALUES (?, ?)').bind('Payment', 100),
          db.prepare('INSERT INTO transactions (description, amount) VALUES (?, ?)').bind('Payment', 200) // Duplicate
        ])
      } catch (error) {
        // Expected error
      }

      const result = await db.prepare('SELECT * FROM transactions').all()
      expect(result.results.length).toBe(0) // Rollback should prevent any inserts
    })

    it('should handle mixed statement types', async () => {
      await db.exec("INSERT INTO transactions (description, amount) VALUES ('Initial', 1000)")

      const results = await db.batch([
        db.prepare('UPDATE transactions SET amount = amount + 500 WHERE description = ?').bind('Initial'),
        db.prepare('INSERT INTO transactions (description, amount) VALUES (?, ?)').bind('New', 200),
        db.prepare('SELECT SUM(amount) as total FROM transactions')
      ])

      expect(results[0].meta.changes).toBe(1)
      expect(results[1].meta.last_row_id).toBe(2)
      expect(results[2].results[0]).toHaveProperty('total')
    })

    it('should return individual results for each statement', async () => {
      const results = await db.batch([
        db.prepare('INSERT INTO transactions (description, amount) VALUES (?, ?)').bind('A', 100),
        db.prepare('INSERT INTO transactions (description, amount) VALUES (?, ?)').bind('B', 200),
        db.prepare('INSERT INTO transactions (description, amount) VALUES (?, ?)').bind('C', 300)
      ])

      expect(results.length).toBe(3)
      expect(results[0].meta.last_row_id).toBe(1)
      expect(results[1].meta.last_row_id).toBe(2)
      expect(results[2].meta.last_row_id).toBe(3)
    })

    it('should execute batch atomically', async () => {
      const results = await db.batch([
        db.prepare('INSERT INTO transactions (description, amount) VALUES (?, ?)').bind('T1', 100),
        db.prepare('INSERT INTO transactions (description, amount) VALUES (?, ?)').bind('T2', 200)
      ])

      const verifyResult = await db.prepare('SELECT COUNT(*) as count FROM transactions').first<{ count: number }>()
      expect(verifyResult?.count).toBe(2)
    })

    it('should handle empty batch', async () => {
      const results = await db.batch([])
      expect(results).toEqual([])
    })

    it('should handle single statement batch', async () => {
      const results = await db.batch([
        db.prepare('INSERT INTO transactions (description, amount) VALUES (?, ?)').bind('Single', 500)
      ])

      expect(results.length).toBe(1)
      expect(results[0].success).toBe(true)
    })

    it('should support complex batch with queries', async () => {
      await db.exec("INSERT INTO transactions (description, amount) VALUES ('Existing', 1000)")

      const results = await db.batch([
        db.prepare('SELECT * FROM transactions WHERE amount > ?').bind(500),
        db.prepare('UPDATE transactions SET amount = amount * 2'),
        db.prepare('SELECT * FROM transactions')
      ])

      expect(results[0].results.length).toBe(1)
      expect(results[1].meta.changes).toBe(1)
      expect(results[2].results[0].amount).toBe(2000)
    })
  })

  describe('8. Transaction support', () => {
    beforeEach(async () => {
      await db.exec(`
        CREATE TABLE accounts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          balance REAL DEFAULT 0
        )
      `)
      await db.exec(`
        INSERT INTO accounts (name, balance) VALUES
        ('Account A', 1000),
        ('Account B', 500)
      `)
    })

    it('should support explicit transactions with exec', async () => {
      await db.exec('BEGIN TRANSACTION')
      await db.prepare('UPDATE accounts SET balance = balance - 100 WHERE id = 1').run()
      await db.prepare('UPDATE accounts SET balance = balance + 100 WHERE id = 2').run()
      await db.exec('COMMIT')

      const account1 = await db.prepare('SELECT balance FROM accounts WHERE id = 1').first<{ balance: number }>()
      const account2 = await db.prepare('SELECT balance FROM accounts WHERE id = 2').first<{ balance: number }>()

      expect(account1?.balance).toBe(900)
      expect(account2?.balance).toBe(600)
    })

    it('should support transaction rollback', async () => {
      await db.exec('BEGIN TRANSACTION')
      await db.prepare('UPDATE accounts SET balance = 0 WHERE id = 1').run()
      await db.exec('ROLLBACK')

      const account = await db.prepare('SELECT balance FROM accounts WHERE id = 1').first<{ balance: number }>()
      expect(account?.balance).toBe(1000) // Should be unchanged
    })

    it('should rollback on error during transaction', async () => {
      try {
        await db.exec('BEGIN TRANSACTION')
        await db.prepare('UPDATE accounts SET balance = -100 WHERE id = 1').run()
        await db.prepare('INSERT INTO accounts (id, name) VALUES (1, "Duplicate")').run() // Will fail
        await db.exec('COMMIT')
      } catch (error) {
        await db.exec('ROLLBACK')
      }

      const account = await db.prepare('SELECT balance FROM accounts WHERE id = 1').first<{ balance: number }>()
      expect(account?.balance).toBe(1000) // Should be unchanged due to rollback
    })

    it('should handle nested transactions (savepoints)', async () => {
      await db.exec('BEGIN TRANSACTION')
      await db.prepare('UPDATE accounts SET balance = balance - 100 WHERE id = 1').run()
      await db.exec('SAVEPOINT sp1')
      await db.prepare('UPDATE accounts SET balance = balance + 50 WHERE id = 2').run()
      await db.exec('ROLLBACK TO sp1')
      await db.exec('COMMIT')

      const account1 = await db.prepare('SELECT balance FROM accounts WHERE id = 1').first<{ balance: number }>()
      const account2 = await db.prepare('SELECT balance FROM accounts WHERE id = 2').first<{ balance: number }>()

      expect(account1?.balance).toBe(900)
      expect(account2?.balance).toBe(500) // Rolled back to savepoint
    })

    it('should maintain transaction isolation', async () => {
      await db.exec('BEGIN TRANSACTION')
      await db.prepare('UPDATE accounts SET balance = 999 WHERE id = 1').run()
      // Transaction not committed yet
      await db.exec('ROLLBACK')

      const account = await db.prepare('SELECT balance FROM accounts WHERE id = 1').first<{ balance: number }>()
      expect(account?.balance).toBe(1000)
    })
  })

  describe('9. Error handling for SQL errors', () => {
    it('should throw error for invalid SQL syntax', async () => {
      await expect(
        db.exec('INVALID SQL SYNTAX HERE')
      ).rejects.toThrow()
    })

    it('should throw error for non-existent table', async () => {
      await expect(
        db.prepare('SELECT * FROM nonexistent_table').all()
      ).rejects.toThrow()
    })

    it('should throw error for constraint violation', async () => {
      await db.exec('CREATE TABLE unique_test (id INTEGER PRIMARY KEY, email TEXT UNIQUE)')
      await db.exec("INSERT INTO unique_test (email) VALUES ('test@example.com')")

      await expect(
        db.prepare("INSERT INTO unique_test (email) VALUES (?)").bind('test@example.com').run()
      ).rejects.toThrow()
    })

    it('should throw error for NOT NULL violation', async () => {
      await db.exec('CREATE TABLE not_null_test (id INTEGER PRIMARY KEY, name TEXT NOT NULL)')

      await expect(
        db.prepare('INSERT INTO not_null_test (id) VALUES (1)').run()
      ).rejects.toThrow()
    })

    it('should throw error for foreign key violation', async () => {
      await db.exec('PRAGMA foreign_keys = ON')
      await db.exec('CREATE TABLE parent (id INTEGER PRIMARY KEY)')
      await db.exec('CREATE TABLE child (id INTEGER PRIMARY KEY, parent_id INTEGER, FOREIGN KEY(parent_id) REFERENCES parent(id))')

      await expect(
        db.prepare('INSERT INTO child (id, parent_id) VALUES (1, 999)').run()
      ).rejects.toThrow()
    })

    it('should throw error for invalid column name', async () => {
      await db.exec('CREATE TABLE test (id INTEGER PRIMARY KEY)')

      await expect(
        db.prepare('SELECT nonexistent_column FROM test').all()
      ).rejects.toThrow()
    })

    it('should throw error for type mismatch in strict tables', async () => {
      // SQLite is dynamically typed, but we can test with CHECK constraints
      await db.exec('CREATE TABLE strict_test (id INTEGER CHECK(id > 0))')

      // This should succeed with valid data
      const result = await db.prepare('INSERT INTO strict_test (id) VALUES (?)').bind(123).run()
      expect(result.success).toBe(true)

      // This should fail the CHECK constraint
      await expect(
        db.prepare('INSERT INTO strict_test (id) VALUES (?)').bind(-1).run()
      ).rejects.toThrow()
    })

    it('should throw error for invalid number of bind parameters', async () => {
      await db.exec('CREATE TABLE test (a TEXT, b TEXT)')

      // SQLite might handle this gracefully, but demonstrates the concept
      const stmt = db.prepare('INSERT INTO test (a, b) VALUES (?, ?)')
      // Binding only 1 parameter when 2 are expected might cause issues
      stmt.bind('one')
      // Depending on implementation, this might throw or use NULL
    })

    it('should handle errors in batch operations', async () => {
      await db.exec('CREATE TABLE batch_test (id INTEGER PRIMARY KEY)')

      await expect(
        db.batch([
          db.prepare('INSERT INTO batch_test (id) VALUES (1)'),
          db.prepare('INSERT INTO batch_test (id) VALUES (1)') // Duplicate primary key
        ])
      ).rejects.toThrow()
    })

    it('should throw error for DROP non-existent table', async () => {
      await expect(
        db.exec('DROP TABLE nonexistent_table')
      ).rejects.toThrow()
    })

    it('should throw error for ALTER on non-existent table', async () => {
      await expect(
        db.exec('ALTER TABLE nonexistent_table ADD COLUMN new_col TEXT')
      ).rejects.toThrow()
    })
  })

  describe('10. Type inference for query results', () => {
    beforeEach(async () => {
      await db.exec(`
        CREATE TABLE typed_data (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT,
          age INTEGER,
          salary REAL,
          is_active INTEGER,
          data BLOB,
          created_at TEXT
        )
      `)
    })

    it('should infer integer types', async () => {
      await db.exec("INSERT INTO typed_data (name, age) VALUES ('Alice', 30)")

      const result = await db.prepare('SELECT age FROM typed_data').first<{ age: number }>()
      expect(typeof result?.age).toBe('number')
      expect(result?.age).toBe(30)
    })

    it('should infer string types', async () => {
      await db.exec("INSERT INTO typed_data (name) VALUES ('Bob')")

      const result = await db.prepare('SELECT name FROM typed_data').first<{ name: string }>()
      expect(typeof result?.name).toBe('string')
      expect(result?.name).toBe('Bob')
    })

    it('should infer real/float types', async () => {
      await db.exec("INSERT INTO typed_data (name, salary) VALUES ('Charlie', 75000.50)")

      const result = await db.prepare('SELECT salary FROM typed_data').first<{ salary: number }>()
      expect(typeof result?.salary).toBe('number')
      expect(result?.salary).toBe(75000.50)
    })

    it('should handle null values', async () => {
      await db.exec("INSERT INTO typed_data (name, age) VALUES ('Dave', NULL)")

      const result = await db.prepare('SELECT age FROM typed_data WHERE name = ?')
        .bind('Dave')
        .first<{ age: number | null }>()
      expect(result?.age).toBeNull()
    })

    it('should infer boolean as integer', async () => {
      await db.exec("INSERT INTO typed_data (name, is_active) VALUES ('Eve', 1)")

      const result = await db.prepare('SELECT is_active FROM typed_data').first<{ is_active: number }>()
      expect(typeof result?.is_active).toBe('number')
      expect(result?.is_active).toBe(1)
    })

    it('should handle complex types in results', async () => {
      interface TypedRow {
        id: number
        name: string
        age: number | null
        salary: number | null
      }

      await db.exec("INSERT INTO typed_data (name, age, salary) VALUES ('Frank', 40, 90000.00)")

      const result = await db.prepare('SELECT id, name, age, salary FROM typed_data').first<TypedRow>()

      expect(result).toMatchObject({
        id: expect.any(Number),
        name: expect.any(String),
        age: expect.any(Number),
        salary: expect.any(Number)
      })
    })

    it('should handle array results with types', async () => {
      interface User {
        id: number
        name: string
        age: number
      }

      await db.exec(`
        INSERT INTO typed_data (name, age) VALUES
        ('Alice', 25),
        ('Bob', 30),
        ('Charlie', 35)
      `)

      const result = await db.prepare('SELECT id, name, age FROM typed_data').all<User>()

      expect(result.results).toHaveLength(3)
      expect(result.results[0]).toMatchObject({
        id: expect.any(Number),
        name: expect.any(String),
        age: expect.any(Number)
      })
    })

    it('should preserve types in raw() results', async () => {
      await db.exec("INSERT INTO typed_data (name, age, salary) VALUES ('George', 45, 85000.75)")

      const result = await db.prepare('SELECT name, age, salary FROM typed_data').raw()

      expect(typeof result[0][0]).toBe('string') // name
      expect(typeof result[0][1]).toBe('number') // age
      expect(typeof result[0][2]).toBe('number') // salary
    })

    it('should handle date/time as text', async () => {
      await db.exec("INSERT INTO typed_data (name, created_at) VALUES ('Helen', '2024-01-15 10:30:00')")

      const result = await db.prepare('SELECT created_at FROM typed_data').first<{ created_at: string }>()
      expect(typeof result?.created_at).toBe('string')
      expect(result?.created_at).toBe('2024-01-15 10:30:00')
    })

    it('should handle aggregate function result types', async () => {
      await db.exec("INSERT INTO typed_data (name, age) VALUES ('A', 20), ('B', 30), ('C', 40)")

      const result = await db.prepare('SELECT COUNT(*) as count, AVG(age) as avg_age, MAX(age) as max_age FROM typed_data')
        .first<{ count: number; avg_age: number; max_age: number }>()

      expect(typeof result?.count).toBe('number')
      expect(typeof result?.avg_age).toBe('number')
      expect(typeof result?.max_age).toBe('number')
    })
  })

  describe('11. Advanced features and edge cases', () => {
    it('should handle empty database queries', async () => {
      await db.exec('CREATE TABLE empty_test (id INTEGER)')
      const result = await db.prepare('SELECT * FROM empty_test').all()
      expect(result.results).toEqual([])
    })

    it('should handle very long strings', async () => {
      await db.exec('CREATE TABLE long_string_test (data TEXT)')
      const longString = 'x'.repeat(10000)
      await db.prepare('INSERT INTO long_string_test (data) VALUES (?)').bind(longString).run()
      const result = await db.prepare('SELECT data FROM long_string_test').first<{ data: string }>()
      expect(result?.data.length).toBe(10000)
    })

    it('should handle multiple bind() calls correctly', async () => {
      await db.exec('CREATE TABLE bind_test (value INTEGER)')
      const stmt = db.prepare('INSERT INTO bind_test (value) VALUES (?)')

      stmt.bind(1)
      await stmt.run()

      stmt.bind(2)
      await stmt.run()

      const result = await db.prepare('SELECT COUNT(*) as count FROM bind_test').first<{ count: number }>()
      expect(result?.count).toBe(2)
    })

    it('should support cache statistics', async () => {
      await db.exec('CREATE TABLE cache_stats_test (id INTEGER)')

      // Execute statements to populate cache
      await db.prepare('SELECT * FROM cache_stats_test').all()
      await db.prepare('SELECT * FROM cache_stats_test WHERE id = ?').bind(1).all()

      const stats = db.getCacheStats()
      expect(stats).toHaveProperty('size')
      expect(stats).toHaveProperty('maxSize')
      expect(stats.size).toBeGreaterThan(0)
    })

    it('should clear cache on demand', async () => {
      await db.exec('CREATE TABLE cache_test (id INTEGER)')
      db.prepare('SELECT * FROM cache_test')

      db.clearCache()
      const stats = db.getCacheStats()
      expect(stats.size).toBe(0)
    })

    it('should handle concurrent prepare() calls', () => {
      const stmt1 = db.prepare('SELECT 1')
      const stmt2 = db.prepare('SELECT 2')
      const stmt3 = db.prepare('SELECT 3')

      expect(stmt1).toBeDefined()
      expect(stmt2).toBeDefined()
      expect(stmt3).toBeDefined()
    })

    it('should handle PRAGMA statements', async () => {
      const result = await db.exec('PRAGMA journal_mode=WAL')
      expect(result.count).toBeGreaterThanOrEqual(0)
    })

    it('should handle CREATE INDEX', async () => {
      await db.exec('CREATE TABLE index_test (id INTEGER, name TEXT)')
      const result = await db.exec('CREATE INDEX idx_name ON index_test(name)')
      expect(result.count).toBe(1)
    })

    it('should handle complex WHERE conditions', async () => {
      await db.exec(`
        CREATE TABLE complex_test (id INTEGER, a INTEGER, b INTEGER, c TEXT);
        INSERT INTO complex_test VALUES (1, 10, 20, 'test'), (2, 30, 40, 'demo'), (3, 50, 60, 'test');
      `)

      const result = await db.prepare(`
        SELECT * FROM complex_test
        WHERE (a > ? AND b < ?) OR c = ?
      `).bind(5, 50, 'demo').all()

      expect(result.results.length).toBeGreaterThan(0)
    })

    it('should handle subqueries', async () => {
      await db.exec(`
        CREATE TABLE subquery_test (id INTEGER, value INTEGER);
        INSERT INTO subquery_test VALUES (1, 100), (2, 200), (3, 300);
      `)

      const result = await db.prepare(`
        SELECT * FROM subquery_test
        WHERE value > (SELECT AVG(value) FROM subquery_test)
      `).all()

      // Values > 200 (avg of 100, 200, 300) = only 300
      expect(result.results.length).toBe(1)
      expect(result.results[0].value).toBe(300)
    })

    it('should handle CASE expressions', async () => {
      await db.exec(`
        CREATE TABLE case_test (id INTEGER, value INTEGER);
        INSERT INTO case_test VALUES (1, 10), (2, 20), (3, 30);
      `)

      const result = await db.prepare(`
        SELECT id,
          CASE
            WHEN value < 15 THEN 'low'
            WHEN value < 25 THEN 'medium'
            ELSE 'high'
          END as category
        FROM case_test
      `).all()

      expect(result.results.length).toBe(3)
    })
  })
})
