/**
 * Foreign Key Constraint Tests for MinimalSQLEngine
 *
 * Issue: openflare-37l
 *
 * These tests verify that the MinimalSQLEngine properly enforces foreign key constraints
 * including:
 * 1. FK validation on INSERT (referential integrity)
 * 2. FK validation on UPDATE (referential integrity)
 * 3. ON DELETE RESTRICT/NO ACTION behavior
 * 4. ON DELETE CASCADE behavior
 * 5. ON DELETE SET NULL behavior
 * 6. ON UPDATE CASCADE behavior
 * 7. ON UPDATE SET NULL behavior
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { DoSQLStorage, createDoSQLStorage } from '../src/state/dosql-backend.js';

describe('Foreign Key Constraint Enforcement - MinimalSQLEngine', () => {
  let storage: DoSQLStorage;

  beforeEach(async () => {
    storage = createDoSQLStorage({ id: 'fk-test' });
    await storage.load();
  });

  describe('1. Basic FK constraint parsing', () => {
    it('should parse FOREIGN KEY constraint in CREATE TABLE', () => {
      // Create parent table
      storage.sql.exec(`
        CREATE TABLE departments (
          id INTEGER PRIMARY KEY,
          name TEXT
        )
      `);

      // Create child table with FK constraint
      storage.sql.exec(`
        CREATE TABLE employees (
          id INTEGER PRIMARY KEY,
          name TEXT,
          department_id INTEGER,
          FOREIGN KEY (department_id) REFERENCES departments(id)
        )
      `);

      // Insert into parent should work
      storage.sql.exec(
        `INSERT INTO departments (id, name) VALUES (?, ?)`,
        1,
        'Engineering'
      );

      const result = storage.sql.exec(`SELECT * FROM departments`);
      expect(result.toArray()).toHaveLength(1);
    });

    it('should parse inline REFERENCES constraint on column', () => {
      storage.sql.exec(`
        CREATE TABLE categories (
          id INTEGER PRIMARY KEY,
          name TEXT
        )
      `);

      storage.sql.exec(`
        CREATE TABLE products (
          id INTEGER PRIMARY KEY,
          name TEXT,
          category_id INTEGER REFERENCES categories(id)
        )
      `);

      // Insert into parent
      storage.sql.exec(`INSERT INTO categories (id, name) VALUES (?, ?)`, 1, 'Electronics');

      // Insert into child with valid FK should work
      storage.sql.exec(
        `INSERT INTO products (id, name, category_id) VALUES (?, ?, ?)`,
        1,
        'Laptop',
        1
      );

      const result = storage.sql.exec(`SELECT * FROM products`);
      expect(result.toArray()).toHaveLength(1);
    });

    it('should parse FK with ON DELETE CASCADE', () => {
      storage.sql.exec(`
        CREATE TABLE authors (
          id INTEGER PRIMARY KEY,
          name TEXT
        )
      `);

      storage.sql.exec(`
        CREATE TABLE books (
          id INTEGER PRIMARY KEY,
          title TEXT,
          author_id INTEGER,
          FOREIGN KEY (author_id) REFERENCES authors(id) ON DELETE CASCADE
        )
      `);

      // Verify tables created
      storage.sql.exec(`INSERT INTO authors (id, name) VALUES (?, ?)`, 1, 'Author 1');
      const result = storage.sql.exec(`SELECT * FROM authors`);
      expect(result.toArray()).toHaveLength(1);
    });

    it('should parse FK with ON UPDATE SET NULL', () => {
      storage.sql.exec(`
        CREATE TABLE managers (
          id INTEGER PRIMARY KEY,
          name TEXT
        )
      `);

      storage.sql.exec(`
        CREATE TABLE teams (
          id INTEGER PRIMARY KEY,
          name TEXT,
          manager_id INTEGER,
          FOREIGN KEY (manager_id) REFERENCES managers(id) ON UPDATE SET NULL
        )
      `);

      storage.sql.exec(`INSERT INTO managers (id, name) VALUES (?, ?)`, 1, 'Manager 1');
      const result = storage.sql.exec(`SELECT * FROM managers`);
      expect(result.toArray()).toHaveLength(1);
    });
  });

  describe('2. FK validation on INSERT', () => {
    beforeEach(() => {
      // Set up parent-child relationship
      storage.sql.exec(`
        CREATE TABLE departments (
          id INTEGER PRIMARY KEY,
          name TEXT
        )
      `);

      storage.sql.exec(`
        CREATE TABLE employees (
          id INTEGER PRIMARY KEY,
          name TEXT,
          department_id INTEGER,
          FOREIGN KEY (department_id) REFERENCES departments(id)
        )
      `);

      // Insert valid department
      storage.sql.exec(`INSERT INTO departments (id, name) VALUES (?, ?)`, 1, 'Engineering');
      storage.sql.exec(`INSERT INTO departments (id, name) VALUES (?, ?)`, 2, 'Sales');
    });

    it('should allow INSERT with valid FK reference', () => {
      storage.sql.exec(
        `INSERT INTO employees (id, name, department_id) VALUES (?, ?, ?)`,
        1,
        'John',
        1
      );

      const result = storage.sql.exec(`SELECT * FROM employees WHERE id = ?`, 1);
      const rows = result.toArray();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        name: 'John',
        department_id: 1,
      });
    });

    it('should allow INSERT with NULL FK value', () => {
      storage.sql.exec(
        `INSERT INTO employees (id, name, department_id) VALUES (?, ?, NULL)`,
        1,
        'Contractor'
      );

      const result = storage.sql.exec(`SELECT * FROM employees WHERE id = ?`, 1);
      const rows = result.toArray();
      expect(rows).toHaveLength(1);
      expect(rows[0].department_id).toBeNull();
    });

    it('should reject INSERT with invalid FK reference', () => {
      expect(() => {
        storage.sql.exec(
          `INSERT INTO employees (id, name, department_id) VALUES (?, ?, ?)`,
          1,
          'John',
          999 // Non-existent department
        );
      }).toThrow(/FOREIGN KEY constraint failed/i);
    });

    it('should reject INSERT referencing non-existent parent table', () => {
      storage.sql.exec(`
        CREATE TABLE orphans (
          id INTEGER PRIMARY KEY,
          ref_id INTEGER,
          FOREIGN KEY (ref_id) REFERENCES nonexistent_table(id)
        )
      `);

      expect(() => {
        storage.sql.exec(`INSERT INTO orphans (id, ref_id) VALUES (?, ?)`, 1, 1);
      }).toThrow(/FOREIGN KEY constraint failed.*does not exist/i);
    });
  });

  describe('3. FK validation on UPDATE', () => {
    beforeEach(() => {
      storage.sql.exec(`
        CREATE TABLE departments (
          id INTEGER PRIMARY KEY,
          name TEXT
        )
      `);

      storage.sql.exec(`
        CREATE TABLE employees (
          id INTEGER PRIMARY KEY,
          name TEXT,
          department_id INTEGER,
          FOREIGN KEY (department_id) REFERENCES departments(id)
        )
      `);

      storage.sql.exec(`INSERT INTO departments (id, name) VALUES (?, ?)`, 1, 'Engineering');
      storage.sql.exec(`INSERT INTO departments (id, name) VALUES (?, ?)`, 2, 'Sales');
      storage.sql.exec(
        `INSERT INTO employees (id, name, department_id) VALUES (?, ?, ?)`,
        1,
        'John',
        1
      );
    });

    it('should allow UPDATE with valid FK reference', () => {
      storage.sql.exec(
        `UPDATE employees SET department_id = ? WHERE id = ?`,
        2, // Valid department
        1
      );

      const result = storage.sql.exec(`SELECT * FROM employees WHERE id = ?`, 1);
      expect(result.toArray()[0].department_id).toBe(2);
    });

    it('should allow UPDATE setting FK to NULL', () => {
      storage.sql.exec(`UPDATE employees SET department_id = NULL WHERE id = ?`, 1);

      const result = storage.sql.exec(`SELECT * FROM employees WHERE id = ?`, 1);
      expect(result.toArray()[0].department_id).toBeNull();
    });

    it('should reject UPDATE with invalid FK reference', () => {
      expect(() => {
        storage.sql.exec(
          `UPDATE employees SET department_id = ? WHERE id = ?`,
          999, // Non-existent department
          1
        );
      }).toThrow(/FOREIGN KEY constraint failed/i);
    });
  });

  describe('4. ON DELETE RESTRICT/NO ACTION', () => {
    beforeEach(() => {
      storage.sql.exec(`
        CREATE TABLE departments (
          id INTEGER PRIMARY KEY,
          name TEXT
        )
      `);

      storage.sql.exec(`
        CREATE TABLE employees (
          id INTEGER PRIMARY KEY,
          name TEXT,
          department_id INTEGER,
          FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE RESTRICT
        )
      `);

      storage.sql.exec(`INSERT INTO departments (id, name) VALUES (?, ?)`, 1, 'Engineering');
      storage.sql.exec(
        `INSERT INTO employees (id, name, department_id) VALUES (?, ?, ?)`,
        1,
        'John',
        1
      );
    });

    it('should reject DELETE when child rows exist (RESTRICT)', () => {
      expect(() => {
        storage.sql.exec(`DELETE FROM departments WHERE id = ?`, 1);
      }).toThrow(/FOREIGN KEY constraint failed.*cannot delete/i);

      // Verify parent row still exists
      const result = storage.sql.exec(`SELECT * FROM departments WHERE id = ?`, 1);
      expect(result.toArray()).toHaveLength(1);
    });

    it('should allow DELETE when no child rows reference the parent', () => {
      // First remove the employee
      storage.sql.exec(`DELETE FROM employees WHERE id = ?`, 1);

      // Now we can delete the department
      storage.sql.exec(`DELETE FROM departments WHERE id = ?`, 1);

      const result = storage.sql.exec(`SELECT * FROM departments WHERE id = ?`, 1);
      expect(result.toArray()).toHaveLength(0);
    });

    it('should apply NO ACTION by default (same as RESTRICT)', () => {
      storage.sql.exec(`
        CREATE TABLE projects (
          id INTEGER PRIMARY KEY,
          name TEXT
        )
      `);

      storage.sql.exec(`
        CREATE TABLE tasks (
          id INTEGER PRIMARY KEY,
          title TEXT,
          project_id INTEGER,
          FOREIGN KEY (project_id) REFERENCES projects(id)
        )
      `);

      storage.sql.exec(`INSERT INTO projects (id, name) VALUES (?, ?)`, 1, 'Project A');
      storage.sql.exec(`INSERT INTO tasks (id, title, project_id) VALUES (?, ?, ?)`, 1, 'Task 1', 1);

      expect(() => {
        storage.sql.exec(`DELETE FROM projects WHERE id = ?`, 1);
      }).toThrow(/FOREIGN KEY constraint failed.*cannot delete/i);
    });
  });

  describe('5. ON DELETE CASCADE', () => {
    beforeEach(() => {
      storage.sql.exec(`
        CREATE TABLE departments (
          id INTEGER PRIMARY KEY,
          name TEXT
        )
      `);

      storage.sql.exec(`
        CREATE TABLE employees (
          id INTEGER PRIMARY KEY,
          name TEXT,
          department_id INTEGER,
          FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE CASCADE
        )
      `);

      storage.sql.exec(`INSERT INTO departments (id, name) VALUES (?, ?)`, 1, 'Engineering');
      storage.sql.exec(`INSERT INTO departments (id, name) VALUES (?, ?)`, 2, 'Sales');
      storage.sql.exec(`INSERT INTO employees (id, name, department_id) VALUES (?, ?, ?)`, 1, 'John', 1);
      storage.sql.exec(`INSERT INTO employees (id, name, department_id) VALUES (?, ?, ?)`, 2, 'Jane', 1);
      storage.sql.exec(`INSERT INTO employees (id, name, department_id) VALUES (?, ?, ?)`, 3, 'Bob', 2);
    });

    it('should CASCADE DELETE to child rows', () => {
      // Delete department 1 should cascade delete John and Jane
      storage.sql.exec(`DELETE FROM departments WHERE id = ?`, 1);

      // Department should be gone
      const depts = storage.sql.exec(`SELECT * FROM departments WHERE id = ?`, 1);
      expect(depts.toArray()).toHaveLength(0);

      // John and Jane should be gone
      const emps = storage.sql.exec(`SELECT * FROM employees WHERE department_id = ?`, 1);
      expect(emps.toArray()).toHaveLength(0);

      // Bob should still exist
      const bob = storage.sql.exec(`SELECT * FROM employees WHERE id = ?`, 3);
      expect(bob.toArray()).toHaveLength(1);
    });

    it('should CASCADE DELETE recursively through multiple levels', () => {
      // Create a third level: tasks belonging to employees
      storage.sql.exec(`
        CREATE TABLE tasks (
          id INTEGER PRIMARY KEY,
          title TEXT,
          employee_id INTEGER,
          FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
        )
      `);

      storage.sql.exec(`INSERT INTO tasks (id, title, employee_id) VALUES (?, ?, ?)`, 1, 'Task A', 1);
      storage.sql.exec(`INSERT INTO tasks (id, title, employee_id) VALUES (?, ?, ?)`, 2, 'Task B', 1);
      storage.sql.exec(`INSERT INTO tasks (id, title, employee_id) VALUES (?, ?, ?)`, 3, 'Task C', 3);

      // Delete department 1 should cascade to employees, then to tasks
      storage.sql.exec(`DELETE FROM departments WHERE id = ?`, 1);

      // Tasks for John should be gone
      const johnTasks = storage.sql.exec(`SELECT * FROM tasks WHERE employee_id = ?`, 1);
      expect(johnTasks.toArray()).toHaveLength(0);

      // Bob's task should still exist
      const bobTasks = storage.sql.exec(`SELECT * FROM tasks WHERE employee_id = ?`, 3);
      expect(bobTasks.toArray()).toHaveLength(1);
    });
  });

  describe('6. ON DELETE SET NULL', () => {
    beforeEach(() => {
      storage.sql.exec(`
        CREATE TABLE managers (
          id INTEGER PRIMARY KEY,
          name TEXT
        )
      `);

      storage.sql.exec(`
        CREATE TABLE teams (
          id INTEGER PRIMARY KEY,
          name TEXT,
          manager_id INTEGER,
          FOREIGN KEY (manager_id) REFERENCES managers(id) ON DELETE SET NULL
        )
      `);

      storage.sql.exec(`INSERT INTO managers (id, name) VALUES (?, ?)`, 1, 'Alice');
      storage.sql.exec(`INSERT INTO managers (id, name) VALUES (?, ?)`, 2, 'Bob');
      storage.sql.exec(`INSERT INTO teams (id, name, manager_id) VALUES (?, ?, ?)`, 1, 'Team A', 1);
      storage.sql.exec(`INSERT INTO teams (id, name, manager_id) VALUES (?, ?, ?)`, 2, 'Team B', 1);
      storage.sql.exec(`INSERT INTO teams (id, name, manager_id) VALUES (?, ?, ?)`, 3, 'Team C', 2);
    });

    it('should SET NULL in child rows when parent is deleted', () => {
      // Delete manager 1
      storage.sql.exec(`DELETE FROM managers WHERE id = ?`, 1);

      // Manager should be gone
      const managers = storage.sql.exec(`SELECT * FROM managers WHERE id = ?`, 1);
      expect(managers.toArray()).toHaveLength(0);

      // Teams A and B should have NULL manager_id
      const teamA = storage.sql.exec(`SELECT * FROM teams WHERE id = ?`, 1);
      expect(teamA.toArray()[0].manager_id).toBeNull();

      const teamB = storage.sql.exec(`SELECT * FROM teams WHERE id = ?`, 2);
      expect(teamB.toArray()[0].manager_id).toBeNull();

      // Team C should still have manager 2
      const teamC = storage.sql.exec(`SELECT * FROM teams WHERE id = ?`, 3);
      expect(teamC.toArray()[0].manager_id).toBe(2);
    });
  });

  describe('7. ON UPDATE RESTRICT/NO ACTION', () => {
    beforeEach(() => {
      storage.sql.exec(`
        CREATE TABLE categories (
          id INTEGER PRIMARY KEY,
          name TEXT
        )
      `);

      storage.sql.exec(`
        CREATE TABLE products (
          id INTEGER PRIMARY KEY,
          name TEXT,
          category_id INTEGER,
          FOREIGN KEY (category_id) REFERENCES categories(id) ON UPDATE RESTRICT
        )
      `);

      storage.sql.exec(`INSERT INTO categories (id, name) VALUES (?, ?)`, 1, 'Electronics');
      storage.sql.exec(`INSERT INTO products (id, name, category_id) VALUES (?, ?, ?)`, 1, 'Laptop', 1);
    });

    it('should reject UPDATE of parent PK when child rows reference it', () => {
      expect(() => {
        storage.sql.exec(`UPDATE categories SET id = ? WHERE id = ?`, 100, 1);
      }).toThrow(/FOREIGN KEY constraint failed.*cannot update/i);

      // Category ID should remain unchanged
      const cats = storage.sql.exec(`SELECT * FROM categories WHERE id = ?`, 1);
      expect(cats.toArray()).toHaveLength(1);
    });

    it('should allow UPDATE of non-referenced columns', () => {
      storage.sql.exec(`UPDATE categories SET name = ? WHERE id = ?`, 'Electronics & Gadgets', 1);

      const result = storage.sql.exec(`SELECT * FROM categories WHERE id = ?`, 1);
      expect(result.toArray()[0].name).toBe('Electronics & Gadgets');
    });
  });

  describe('8. ON UPDATE CASCADE', () => {
    beforeEach(() => {
      storage.sql.exec(`
        CREATE TABLE categories (
          id INTEGER PRIMARY KEY,
          name TEXT
        )
      `);

      storage.sql.exec(`
        CREATE TABLE products (
          id INTEGER PRIMARY KEY,
          name TEXT,
          category_id INTEGER,
          FOREIGN KEY (category_id) REFERENCES categories(id) ON UPDATE CASCADE
        )
      `);

      storage.sql.exec(`INSERT INTO categories (id, name) VALUES (?, ?)`, 1, 'Electronics');
      storage.sql.exec(`INSERT INTO products (id, name, category_id) VALUES (?, ?, ?)`, 1, 'Laptop', 1);
      storage.sql.exec(`INSERT INTO products (id, name, category_id) VALUES (?, ?, ?)`, 2, 'Phone', 1);
    });

    it('should CASCADE UPDATE to child rows', () => {
      // Update category ID from 1 to 100
      storage.sql.exec(`UPDATE categories SET id = ? WHERE id = ?`, 100, 1);

      // Category should have new ID
      const cats = storage.sql.exec(`SELECT * FROM categories WHERE id = ?`, 100);
      expect(cats.toArray()).toHaveLength(1);

      // Products should have updated FK
      const products = storage.sql.exec(`SELECT * FROM products WHERE category_id = ?`, 100);
      expect(products.toArray()).toHaveLength(2);

      // Old FK value should have no products
      const oldProducts = storage.sql.exec(`SELECT * FROM products WHERE category_id = ?`, 1);
      expect(oldProducts.toArray()).toHaveLength(0);
    });
  });

  describe('9. ON UPDATE SET NULL', () => {
    beforeEach(() => {
      storage.sql.exec(`
        CREATE TABLE vendors (
          id INTEGER PRIMARY KEY,
          name TEXT
        )
      `);

      storage.sql.exec(`
        CREATE TABLE orders (
          id INTEGER PRIMARY KEY,
          description TEXT,
          vendor_id INTEGER,
          FOREIGN KEY (vendor_id) REFERENCES vendors(id) ON UPDATE SET NULL
        )
      `);

      storage.sql.exec(`INSERT INTO vendors (id, name) VALUES (?, ?)`, 1, 'Vendor A');
      storage.sql.exec(`INSERT INTO orders (id, description, vendor_id) VALUES (?, ?, ?)`, 1, 'Order 1', 1);
      storage.sql.exec(`INSERT INTO orders (id, description, vendor_id) VALUES (?, ?, ?)`, 2, 'Order 2', 1);
    });

    it('should SET NULL in child rows when parent PK is updated', () => {
      // Update vendor ID from 1 to 100
      storage.sql.exec(`UPDATE vendors SET id = ? WHERE id = ?`, 100, 1);

      // Vendor should have new ID
      const vendors = storage.sql.exec(`SELECT * FROM vendors WHERE id = ?`, 100);
      expect(vendors.toArray()).toHaveLength(1);

      // Orders should have NULL vendor_id
      const order1 = storage.sql.exec(`SELECT * FROM orders WHERE id = ?`, 1);
      expect(order1.toArray()[0].vendor_id).toBeNull();

      const order2 = storage.sql.exec(`SELECT * FROM orders WHERE id = ?`, 2);
      expect(order2.toArray()[0].vendor_id).toBeNull();
    });
  });

  describe('10. Composite Foreign Keys', () => {
    beforeEach(() => {
      storage.sql.exec(`
        CREATE TABLE lookup (
          type TEXT,
          code TEXT,
          description TEXT,
          PRIMARY KEY (type, code)
        )
      `);

      storage.sql.exec(`
        CREATE TABLE records (
          id INTEGER PRIMARY KEY,
          lookup_type TEXT,
          lookup_code TEXT,
          FOREIGN KEY (lookup_type, lookup_code) REFERENCES lookup(type, code)
        )
      `);

      storage.sql.exec(
        `INSERT INTO lookup (type, code, description) VALUES (?, ?, ?)`,
        'STATUS',
        'ACTIVE',
        'Active status'
      );
      storage.sql.exec(
        `INSERT INTO lookup (type, code, description) VALUES (?, ?, ?)`,
        'STATUS',
        'INACTIVE',
        'Inactive status'
      );
    });

    it('should validate composite FK on INSERT', () => {
      // Valid composite FK
      storage.sql.exec(
        `INSERT INTO records (id, lookup_type, lookup_code) VALUES (?, ?, ?)`,
        1,
        'STATUS',
        'ACTIVE'
      );

      const result = storage.sql.exec(`SELECT * FROM records WHERE id = ?`, 1);
      expect(result.toArray()).toHaveLength(1);
    });

    it('should reject invalid composite FK on INSERT', () => {
      expect(() => {
        storage.sql.exec(
          `INSERT INTO records (id, lookup_type, lookup_code) VALUES (?, ?, ?)`,
          1,
          'STATUS',
          'UNKNOWN' // This combination doesn't exist
        );
      }).toThrow(/FOREIGN KEY constraint failed/i);
    });

    it('should allow NULL values in composite FK', () => {
      storage.sql.exec(
        `INSERT INTO records (id, lookup_type, lookup_code) VALUES (?, NULL, NULL)`,
        1
      );

      const result = storage.sql.exec(`SELECT * FROM records WHERE id = ?`, 1);
      const rows = result.toArray();
      expect(rows).toHaveLength(1);
      expect(rows[0].lookup_type).toBeNull();
    });
  });
});
