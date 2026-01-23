/**
 * Import Organization Tests
 *
 * Verifies that imports are organized consistently across source files:
 * 1. External packages first (npm packages, node: builtins, @scoped packages)
 * 2. Internal @openflare packages second
 * 3. Relative imports last (./foo, ../bar)
 *
 * This is a RED test - it should initially FAIL to prove the need for cleanup.
 */

import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

// Root of the openflare project
const PROJECT_ROOT = path.resolve(__dirname, '../../../');
const PACKAGES_DIR = path.join(PROJECT_ROOT, 'packages');

/**
 * Import categories for ordering
 */
type ImportCategory = 'external' | 'internal' | 'relative';

/**
 * Parsed import statement
 */
interface ParsedImport {
  statement: string;
  module: string;
  category: ImportCategory;
  lineNumber: number;
}

/**
 * Classify an import module path into its category
 */
function classifyImport(modulePath: string): ImportCategory {
  // Relative imports start with . or ..
  if (modulePath.startsWith('./') || modulePath.startsWith('../')) {
    return 'relative';
  }

  // Internal @openflare packages
  if (modulePath.startsWith('@openflare/')) {
    return 'internal';
  }

  // Everything else is external (npm packages, node: builtins, @scoped packages)
  return 'external';
}

/**
 * Parse import statements from TypeScript source code
 */
function parseImports(source: string): ParsedImport[] {
  const imports: ParsedImport[] = [];
  const lines = source.split('\n');

  // Match various import forms:
  // import { x } from 'module'
  // import x from 'module'
  // import * as x from 'module'
  // import type { x } from 'module'
  // import 'module'
  const importRegex = /^import\s+(?:type\s+)?(?:(?:\{[^}]*\}|\*\s+as\s+\w+|\w+)(?:\s*,\s*(?:\{[^}]*\}|\*\s+as\s+\w+|\w+))*\s+from\s+)?['"]([^'"]+)['"]/;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    // Skip empty lines and comments
    if (!line || line.startsWith('//') || line.startsWith('/*') || line.startsWith('*')) {
      continue;
    }

    // Stop at the first non-import statement (after we've seen imports)
    if (imports.length > 0 && !line.startsWith('import')) {
      // Allow re-exports that are common after imports
      if (!line.startsWith('export')) {
        break;
      }
    }

    const match = line.match(importRegex);
    if (match) {
      const modulePath = match[1];
      imports.push({
        statement: line,
        module: modulePath,
        category: classifyImport(modulePath),
        lineNumber: i + 1,
      });
    }
  }

  return imports;
}

/**
 * Check if imports are in the correct order
 * Returns an array of violations
 */
function checkImportOrder(imports: ParsedImport[]): string[] {
  const violations: string[] = [];
  const categoryOrder: ImportCategory[] = ['external', 'internal', 'relative'];

  let lastCategory: ImportCategory | null = null;
  let lastCategoryEndLine = 0;

  for (const imp of imports) {
    if (lastCategory === null) {
      lastCategory = imp.category;
      lastCategoryEndLine = imp.lineNumber;
      continue;
    }

    const lastIndex = categoryOrder.indexOf(lastCategory);
    const currentIndex = categoryOrder.indexOf(imp.category);

    // Category went backwards - this is a violation
    if (currentIndex < lastIndex) {
      violations.push(
        `Line ${imp.lineNumber}: '${imp.module}' (${imp.category}) should come before ${lastCategory} imports`
      );
    }

    lastCategory = imp.category;
    lastCategoryEndLine = imp.lineNumber;
  }

  return violations;
}

/**
 * Get all TypeScript source files in a directory (excluding tests and node_modules)
 */
function getSourceFiles(dir: string): string[] {
  const files: string[] = [];

  function walk(currentDir: string) {
    if (!fs.existsSync(currentDir)) return;

    const entries = fs.readdirSync(currentDir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);

      // Skip node_modules and dist directories
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') {
          continue;
        }
        walk(fullPath);
      } else if (entry.isFile() && entry.name.endsWith('.ts')) {
        // Skip test files, type declaration files, and config files
        if (
          entry.name.endsWith('.test.ts') ||
          entry.name.endsWith('.spec.ts') ||
          entry.name.endsWith('.d.ts') ||
          entry.name.endsWith('.config.ts')
        ) {
          continue;
        }
        files.push(fullPath);
      }
    }
  }

  walk(dir);
  return files;
}

/**
 * Analyze a file for import organization issues
 */
function analyzeFile(filePath: string): { violations: string[]; imports: ParsedImport[] } {
  const content = fs.readFileSync(filePath, 'utf-8');
  const imports = parseImports(content);
  const violations = checkImportOrder(imports);
  return { violations, imports };
}

describe('Import Organization Consistency', () => {
  // Get all packages with source files
  const packageDirs = fs.readdirSync(PACKAGES_DIR, { withFileTypes: true })
    .filter(d => d.isDirectory() && !d.name.startsWith('.'))
    .map(d => path.join(PACKAGES_DIR, d.name));

  // Collect all source files from all packages
  const allSourceFiles: { file: string; package: string }[] = [];

  for (const pkgDir of packageDirs) {
    const srcDir = path.join(pkgDir, 'src');
    if (fs.existsSync(srcDir)) {
      const files = getSourceFiles(srcDir);
      const pkgName = path.basename(pkgDir);
      for (const file of files) {
        allSourceFiles.push({ file, package: pkgName });
      }
    }
  }

  it('should have source files to analyze', () => {
    expect(allSourceFiles.length).toBeGreaterThan(0);
  });

  describe('Import order validation', () => {
    const filesWithViolations: { file: string; violations: string[] }[] = [];

    for (const { file, package: pkgName } of allSourceFiles) {
      const relativePath = path.relative(PROJECT_ROOT, file);
      const { violations, imports } = analyzeFile(file);

      if (violations.length > 0) {
        filesWithViolations.push({ file: relativePath, violations });
      }

      // Create a test for each file
      it(`${relativePath} should have organized imports`, () => {
        if (violations.length > 0) {
          const message = [
            `Import organization violations in ${relativePath}:`,
            ...violations.map(v => `  - ${v}`),
            '',
            'Expected order: 1) External packages, 2) @openflare packages, 3) Relative imports',
          ].join('\n');
          expect.fail(message);
        }
      });
    }

    // Summary test that shows all violations at once
    it('should have no import organization violations across all files', () => {
      if (filesWithViolations.length > 0) {
        const summary = filesWithViolations.map(({ file, violations }) => [
          `\n${file}:`,
          ...violations.map(v => `  - ${v}`),
        ].join('\n')).join('\n');

        expect.fail(
          `Found ${filesWithViolations.length} file(s) with import organization issues:\n${summary}\n\n` +
          'Expected order: 1) External packages, 2) @openflare packages, 3) Relative imports'
        );
      }
    });
  });

  describe('Import categories', () => {
    it('should correctly classify external imports', () => {
      expect(classifyImport('vitest')).toBe('external');
      expect(classifyImport('node:fs')).toBe('external');
      expect(classifyImport('node:path')).toBe('external');
      expect(classifyImport('@cloudflare/workers-types')).toBe('external');
      expect(classifyImport('linkedom')).toBe('external');
      expect(classifyImport('glob')).toBe('external');
      expect(classifyImport('child_process')).toBe('external');
    });

    it('should correctly classify internal @openflare imports', () => {
      expect(classifyImport('@openflare/do')).toBe('internal');
      expect(classifyImport('@openflare/tunnel')).toBe('internal');
      expect(classifyImport('@openflare/kv')).toBe('internal');
    });

    it('should correctly classify relative imports', () => {
      expect(classifyImport('./types.js')).toBe('relative');
      expect(classifyImport('../iceberg/index.js')).toBe('relative');
      expect(classifyImport('./base.js')).toBe('relative');
      expect(classifyImport('../../utils/helpers.js')).toBe('relative');
    });
  });

  describe('Import parsing', () => {
    it('should parse various import forms', () => {
      const source = `
import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import path from 'node:path';
import type { Tunnel } from './types.js';
import { TunnelError } from './base.js';
`;
      const imports = parseImports(source);

      expect(imports).toHaveLength(5);
      expect(imports[0].module).toBe('vitest');
      expect(imports[1].module).toBe('node:fs');
      expect(imports[2].module).toBe('node:path');
      expect(imports[3].module).toBe('./types.js');
      expect(imports[4].module).toBe('./base.js');
    });

    it('should detect import order violations', () => {
      const source = `
import { foo } from './local.js';
import { bar } from 'external-package';
`;
      const imports = parseImports(source);
      const violations = checkImportOrder(imports);

      expect(violations.length).toBeGreaterThan(0);
      expect(violations[0]).toContain('external-package');
      expect(violations[0]).toContain('should come before');
    });

    it('should accept correctly ordered imports', () => {
      const source = `
import { foo } from 'external-package';
import { bar } from '@openflare/utils';
import { baz } from './local.js';
`;
      const imports = parseImports(source);
      const violations = checkImportOrder(imports);

      expect(violations).toHaveLength(0);
    });
  });
});
