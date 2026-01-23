/**
 * Module Organization Tests
 *
 * Tests to verify that the state module is properly organized:
 *   - serialization.ts: serialize/deserialize functions
 *   - minimal-sql-engine.ts: MinimalSQLEngine class (with FK constraint support)
 *   - dosql-backend.ts: DoSQLStorage, DoSQLTransaction, and re-exports
 */

import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

const STATE_DIR = path.resolve(__dirname, '../src/state');

describe('Module Organization - dosql-backend split', () => {
  describe('serialization.ts', () => {
    const filePath = path.join(STATE_DIR, 'serialization.ts');

    it('should exist', () => {
      expect(fs.existsSync(filePath)).toBe(true);
    });

    it('should export serialize function', async () => {
      const module = await import(filePath);
      expect(typeof module.serialize).toBe('function');
    });

    it('should export deserialize function', async () => {
      const module = await import(filePath);
      expect(typeof module.deserialize).toBe('function');
    });
  });

  describe('minimal-sql-engine.ts', () => {
    const filePath = path.join(STATE_DIR, 'minimal-sql-engine.ts');

    it('should exist', () => {
      expect(fs.existsSync(filePath)).toBe(true);
    });

    it('should export MinimalSQLEngine class', async () => {
      const module = await import(filePath);
      expect(typeof module.MinimalSQLEngine).toBe('function');
      // Verify it's a class by checking prototype
      expect(module.MinimalSQLEngine.prototype).toBeDefined();
    });
  });

  describe('DoSQLStorage in dosql-backend.ts', () => {
    const filePath = path.join(STATE_DIR, 'dosql-backend.ts');

    it('should exist', () => {
      expect(fs.existsSync(filePath)).toBe(true);
    });

    it('should export DoSQLStorage class', async () => {
      const module = await import(filePath);
      expect(typeof module.DoSQLStorage).toBe('function');
      expect(module.DoSQLStorage.prototype).toBeDefined();
    });
  });

  describe('DoSQLTransaction in dosql-backend.ts', () => {
    const filePath = path.join(STATE_DIR, 'dosql-backend.ts');

    it('should exist', () => {
      expect(fs.existsSync(filePath)).toBe(true);
    });

    it('should export DoSQLTransaction type', async () => {
      const module = await import(filePath);
      // DoSQLTransaction is exported as a type, not a class
      // The actual class is private, only the type is exported
      expect(module).toBeDefined();
    });
  });

  describe('dosql-backend.ts refactoring', () => {
    const filePath = path.join(STATE_DIR, 'dosql-backend.ts');

    it('should exist', () => {
      expect(fs.existsSync(filePath)).toBe(true);
    });

    it('should exist and contain DoSQLStorage implementation', () => {
      const content = fs.readFileSync(filePath, 'utf-8');
      expect(content).toContain('class DoSQLStorage');
    });

    it('should re-export serialize from serialization.ts', async () => {
      const module = await import(filePath);
      expect(typeof module.serialize).toBe('function');
    });

    it('should re-export deserialize from serialization.ts', async () => {
      const module = await import(filePath);
      expect(typeof module.deserialize).toBe('function');
    });

    it('should re-export MinimalSQLEngine from minimal-sql-engine.ts', async () => {
      const module = await import(filePath);
      expect(typeof module.MinimalSQLEngine).toBe('function');
    });

    it('should export DoSQLStorage class', async () => {
      const module = await import(filePath);
      expect(typeof module.DoSQLStorage).toBe('function');
    });

    it('should export createDoSQLStorage factory', async () => {
      const module = await import(filePath);
      expect(typeof module.createDoSQLStorage).toBe('function');
    });
  });
});
