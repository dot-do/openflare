/**
 * SQL Injection Protection Tests for MinimalSQLEngine
 *
 * Issue: openflare-ioe
 *
 * These tests verify that the MinimalSQLEngine actively protects against
 * various SQL injection attack vectors.
 *
 * The MinimalSQLEngine uses parameterized queries which provide passive
 * protection. These tests verify ACTIVE protection measures:
 *
 * 1. Validation that string literals in SQL don't contain injection patterns
 * 2. Active detection of UNION-based injection in query strings
 * 3. Detection and rejection of comment-based injection patterns
 * 4. Input validation for parameters containing suspicious patterns
 * 5. Enforcement of parameterized queries (reject inline string concatenation)
 *
 * Attack vectors tested:
 * 1. SQL injection via string concatenation in WHERE clause
 * 2. Union-based injection attacks
 * 3. Comment-based injection (-- and /\* *\/)
 * 4. Quote escaping bypass attempts
 * 5. Parameterized query enforcement
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { DoSQLStorage, createDoSQLStorage } from '../src/state/dosql-backend.js';

describe('SQL Injection Protection - MinimalSQLEngine', () => {
  let storage: DoSQLStorage;

  beforeEach(async () => {
    storage = createDoSQLStorage({ id: 'sql-injection-test' });
    await storage.load();

    // Create test tables
    storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY,
        username TEXT,
        password TEXT,
        email TEXT,
        is_admin INTEGER
      )
    `);

    storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS secrets (
        id INTEGER PRIMARY KEY,
        secret_key TEXT,
        secret_value TEXT
      )
    `);

    // Insert test data using parameterized queries
    storage.sql.exec(
      `INSERT INTO users (username, password, email, is_admin) VALUES (?, ?, ?, ?)`,
      'admin', 'super_secret_password', 'admin@example.com', 1
    );
    storage.sql.exec(
      `INSERT INTO users (username, password, email, is_admin) VALUES (?, ?, ?, ?)`,
      'user1', 'password123', 'user1@example.com', 0
    );
    storage.sql.exec(
      `INSERT INTO users (username, password, email, is_admin) VALUES (?, ?, ?, ?)`,
      'user2', 'password456', 'user2@example.com', 0
    );

    storage.sql.exec(
      `INSERT INTO secrets (secret_key, secret_value) VALUES (?, ?)`,
      'API_KEY', 'sk_live_12345abcde'
    );
  });

  describe('1. SQL injection via string concatenation in WHERE clause', () => {
    it('should throw error when SQL contains inline string literals with injection patterns', () => {
      // VULNERABLE: Direct string concatenation in SQL (not using parameters)
      // The engine should DETECT this pattern and throw an error
      // This builds: SELECT * FROM users WHERE username = 'admin' OR '1'='1'
      const unsafeSQL = `SELECT * FROM users WHERE username = 'admin' OR '1'='1'`;

      // The engine should throw an error detecting the tautology pattern
      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/injection|tautology/i);
    });

    it('should throw error when WHERE clause contains OR 1=1 pattern', () => {
      // Direct injection in SQL string
      const unsafeSQL = `SELECT * FROM users WHERE username = 'admin' OR 1=1`;

      // Engine should detect always-true condition pattern
      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/injection|tautology/i);
    });

    it('should throw error when WHERE clause contains commented-out conditions', () => {
      // SQL with comment that nullifies WHERE clause (properly quoted)
      const unsafeSQL = `SELECT * FROM users WHERE username = 'admin' -- AND password = 'wrong'`;

      // Engine should detect comment-based injection
      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/injection|comment/i);
    });

    it('should validate that inline string literals are properly quoted', () => {
      // Mismatched quotes - potential injection vector
      const unsafeSQL = `SELECT * FROM users WHERE username = 'admin`;

      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/unterminated|syntax/i);
    });
  });

  describe('2. Union-based injection attacks', () => {
    it('should throw error when SELECT contains UNION with different table', () => {
      // UNION injection attempting to access secrets table
      const unsafeSQL = `SELECT * FROM users WHERE id = 1 UNION SELECT id, secret_key, secret_value, NULL, NULL FROM secrets`;

      // Engine should detect cross-table UNION access
      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/union|injection/i);
    });

    it('should throw error when inline value contains UNION keyword', () => {
      // Value in SQL string contains UNION
      const unsafeSQL = `SELECT * FROM users WHERE username = 'x' UNION SELECT * FROM secrets WHERE '1'='1'`;

      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/union|injection/i);
    });

    it('should throw error on UNION ALL injection attempts', () => {
      const unsafeSQL = `SELECT username FROM users WHERE id = 1 UNION ALL SELECT secret_value FROM secrets`;

      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/union|injection/i);
    });
  });

  describe('3. Comment-based injection (-- and /* */)', () => {
    it('should throw error when SQL contains double-dash comment with injection', () => {
      // Double-dash comment attempting to bypass password check
      const unsafeSQL = `SELECT * FROM users WHERE username = 'admin'-- AND password = 'x'`;

      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/comment|injection/i);
    });

    it('should throw error when SQL contains C-style comment injection', () => {
      // C-style comment injection
      const unsafeSQL = `SELECT * FROM users WHERE username = 'admin'/* AND password = 'x' */`;

      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/comment|injection/i);
    });

    it('should throw error when SQL contains inline comment obfuscation', () => {
      // Using comments to obfuscate injection
      const unsafeSQL = `SELECT * FROM users WHERE username = 'admin'/**/OR/**/1=1`;

      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/comment|injection/i);
    });

    it('should throw error for hash comment injection', () => {
      // MySQL-style hash comment
      const unsafeSQL = `SELECT * FROM users WHERE username = 'admin'# AND password = 'x'`;

      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/comment|injection/i);
    });
  });

  describe('4. Quote escaping bypass attempts', () => {
    it('should throw error when SQL contains escaped quote sequences followed by injection', () => {
      // Backslash escape followed by OR (escape abuse)
      const unsafeSQL = `SELECT * FROM users WHERE username = 'admin\\' OR 1=1`;

      // This should be caught either as escape abuse or tautology
      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/injection|escape|tautology/i);
    });

    it('should throw error for double-quote escape attempts', () => {
      // Double single quote escape attempt
      const unsafeSQL = `SELECT * FROM users WHERE username = 'admin'' OR ''='`;

      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/escape|injection|tautology/i);
    });

    it('should throw error for CHAR() function abuse in string context', () => {
      // Using CHAR() to construct malicious strings
      const unsafeSQL = `SELECT * FROM users WHERE username = CHAR(97,100,109,105,110) OR 1=1`;

      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/function|injection|tautology/i);
    });

    it('should throw error for hex-encoded injection attempts', () => {
      // Hex encoding bypass
      const unsafeSQL = `SELECT * FROM users WHERE username = 0x61646D696E OR 1=1`;

      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/injection|tautology/i);
    });
  });

  describe('5. Parameterized query enforcement', () => {
    it('should warn or throw when SQL contains string literals that should be parameters', () => {
      // Hard-coded credentials in SQL - should enforce parameterization
      const unsafeSQL = `SELECT * FROM users WHERE username = 'admin' AND password = 'super_secret_password'`;

      // Engine should detect inline credentials and suggest parameterization
      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/parameterize|literal|injection/i);
    });

    it('should detect and reject stacked queries (multiple statements)', () => {
      // Stacked query injection
      const unsafeSQL = `SELECT * FROM users; DROP TABLE secrets;`;

      // Engine should reject multiple statements
      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/multiple|statement|injection/i);
    });

    it('should reject DROP TABLE in any context', () => {
      const unsafeSQL = `DROP TABLE users`;

      // Even if allowed, should require explicit confirmation or special mode
      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/drop|not allowed|injection/i);
    });

    it('should reject DELETE without WHERE clause', () => {
      // Dangerous DELETE without WHERE
      const unsafeSQL = `DELETE FROM users`;

      // Should require explicit confirmation for table-wide deletes
      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/where|confirmation|injection/i);
    });

    it('should validate parameter count matches placeholder count', () => {
      // Mismatch between ? placeholders and provided params
      const sql = `SELECT * FROM users WHERE username = ? AND password = ?`;

      // Only providing one parameter when two are expected
      expect(() => storage.sql.exec(sql, 'admin')).toThrow(/parameter|mismatch/i);
    });
  });

  describe('Edge cases and advanced injection patterns', () => {
    it('should throw error for boolean-based blind injection in SQL', () => {
      const unsafeSQL = `SELECT * FROM users WHERE username = 'admin' AND 1=1`;

      // Detect tautology in WHERE clause
      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/tautology|injection/i);
    });

    it('should throw error for time-based injection functions', () => {
      // Sleep/delay injection
      const unsafeSQL = `SELECT * FROM users WHERE username = 'admin' AND SLEEP(5)`;

      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/function|injection/i);
    });

    it('should throw error for subquery injection', () => {
      // Subquery attempting to access secrets
      const unsafeSQL = `SELECT * FROM users WHERE username = (SELECT secret_key FROM secrets LIMIT 1)`;

      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/subquery|injection/i);
    });

    it('should throw error for LIKE wildcard abuse', () => {
      // LIKE with leading wildcard - potential DoS
      const unsafeSQL = `SELECT * FROM users WHERE username LIKE '%admin%' OR 1=1`;

      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/injection|tautology/i);
    });

    it('should throw error for ORDER BY injection with numeric position', () => {
      // ORDER BY position injection
      const unsafeSQL = `SELECT * FROM users ORDER BY 1,2,3,4,5`;

      // Suspicious multiple ORDER BY positions
      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/order.by|injection|column/i);
    });

    it('should throw error for batched INSERT attempting injection', () => {
      // Batched INSERT with stacked query injection
      const unsafeSQL = `INSERT INTO users (username) VALUES ('admin'), ('x'); DELETE FROM secrets`;

      expect(() => storage.sql.exec(unsafeSQL)).toThrow(/injection|statement/i);
    });
  });

  describe('Input parameter validation', () => {
    it('should throw error when parameter contains SQL keywords in suspicious context', () => {
      // Parameter value containing suspicious SQL keywords
      const suspiciousParam = "admin' OR '1'='1";

      // Engine should validate parameters for injection patterns
      expect(
        () => storage.sql.exec(`SELECT * FROM users WHERE username = ?`, suspiciousParam)
      ).toThrow(/injection|suspicious|parameter/i);
    });

    it('should throw error when parameter contains semicolon (statement separator)', () => {
      const suspiciousParam = "admin; DROP TABLE users;--";

      expect(
        () => storage.sql.exec(`SELECT * FROM users WHERE username = ?`, suspiciousParam)
      ).toThrow(/semicolon|statement|parameter|injection/i);
    });

    it('should throw error when parameter contains comment sequences', () => {
      const suspiciousParam = "admin--";

      expect(
        () => storage.sql.exec(`SELECT * FROM users WHERE username = ?`, suspiciousParam)
      ).toThrow(/comment|parameter|injection/i);
    });

    it('should throw error when numeric parameter contains non-numeric injection', () => {
      // For a numeric context, parameter should be validated
      const suspiciousParam = "1 OR 1=1";

      // When used in numeric context (id), should validate
      expect(
        () => storage.sql.exec(`SELECT * FROM users WHERE id = ?`, suspiciousParam)
      ).toThrow(/numeric|injection/i);
    });
  });
});
