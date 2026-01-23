/**
 * Type Safety Tests
 *
 * These tests verify that source files do not contain unsafe type assertions
 * or TypeScript escape hatches that can lead to runtime errors.
 *
 * Test cases:
 * 1. dosql-backend.ts has no 'as unknown as' casts
 * 2. state/index.ts has no 'as unknown as' casts
 * 3. auth/middleware.ts has no 'as unknown as' casts
 * 4. No @ts-ignore comments in source files
 * 5. All packages compile with strict mode
 */

import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

const PACKAGES_DIR = path.resolve(__dirname, '../packages');

// Files to check for 'as unknown as' casts
const FILES_TO_CHECK = [
  'packages/do/src/state/dosql-backend.ts',
  'packages/do/src/state/index.ts',
  'packages/api/src/auth/middleware.ts',
];

// Regex patterns for unsafe type assertions
const UNSAFE_CAST_PATTERN = /as\s+unknown\s+as\s+/g;
const TS_IGNORE_PATTERN = /@ts-ignore/g;
const TS_EXPECT_ERROR_PATTERN = /@ts-expect-error/g;
const TS_NOCHECK_PATTERN = /@ts-nocheck/g;

/**
 * Get all TypeScript source files in a directory recursively
 */
function getSourceFiles(dir: string, files: string[] = []): string[] {
  if (!fs.existsSync(dir)) {
    return files;
  }

  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);

    // Skip node_modules and dist directories
    if (entry.name === 'node_modules' || entry.name === 'dist') {
      continue;
    }

    if (entry.isDirectory()) {
      getSourceFiles(fullPath, files);
    } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') && !entry.name.endsWith('.d.ts')) {
      files.push(fullPath);
    }
  }

  return files;
}

/**
 * Find matches in file content with line numbers
 */
function findMatches(content: string, pattern: RegExp): Array<{ line: number; match: string }> {
  const lines = content.split('\n');
  const matches: Array<{ line: number; match: string }> = [];

  lines.forEach((lineContent, index) => {
    const lineMatches = lineContent.match(pattern);
    if (lineMatches) {
      matches.push({
        line: index + 1,
        match: lineContent.trim(),
      });
    }
  });

  return matches;
}

describe('Type Safety - Unsafe Type Assertions', () => {
  describe('dosql-backend.ts has no unsafe casts', () => {
    it('should not contain "as unknown as" casts', () => {
      const filePath = path.resolve(__dirname, '../packages/do/src/state/dosql-backend.ts');

      if (!fs.existsSync(filePath)) {
        throw new Error(`File not found: ${filePath}`);
      }

      const content = fs.readFileSync(filePath, 'utf-8');
      const matches = findMatches(content, UNSAFE_CAST_PATTERN);

      expect(matches, `Found ${matches.length} unsafe "as unknown as" casts in dosql-backend.ts:\n${matches.map(m => `  Line ${m.line}: ${m.match}`).join('\n')}`).toHaveLength(0);
    });
  });

  describe('state/index.ts has no unsafe casts', () => {
    it('should not contain "as unknown as" casts', () => {
      const filePath = path.resolve(__dirname, '../packages/do/src/state/index.ts');

      if (!fs.existsSync(filePath)) {
        throw new Error(`File not found: ${filePath}`);
      }

      const content = fs.readFileSync(filePath, 'utf-8');
      const matches = findMatches(content, UNSAFE_CAST_PATTERN);

      expect(matches, `Found ${matches.length} unsafe "as unknown as" casts in state/index.ts:\n${matches.map(m => `  Line ${m.line}: ${m.match}`).join('\n')}`).toHaveLength(0);
    });
  });

  describe('auth/middleware.ts has no unsafe casts', () => {
    it('should not contain "as unknown as" casts', () => {
      const filePath = path.resolve(__dirname, '../packages/api/src/auth/middleware.ts');

      if (!fs.existsSync(filePath)) {
        throw new Error(`File not found: ${filePath}`);
      }

      const content = fs.readFileSync(filePath, 'utf-8');
      const matches = findMatches(content, UNSAFE_CAST_PATTERN);

      expect(matches, `Found ${matches.length} unsafe "as unknown as" casts in auth/middleware.ts:\n${matches.map(m => `  Line ${m.line}: ${m.match}`).join('\n')}`).toHaveLength(0);
    });
  });
});

describe('Type Safety - No @ts-ignore Comments', () => {
  it('should not have @ts-ignore comments in any source files', () => {
    const sourceFiles = getSourceFiles(path.join(PACKAGES_DIR, 'do/src'))
      .concat(getSourceFiles(path.join(PACKAGES_DIR, 'api/src')));

    const filesWithTsIgnore: Array<{ file: string; matches: Array<{ line: number; match: string }> }> = [];

    for (const file of sourceFiles) {
      const content = fs.readFileSync(file, 'utf-8');
      const matches = findMatches(content, TS_IGNORE_PATTERN);

      if (matches.length > 0) {
        filesWithTsIgnore.push({
          file: path.relative(PACKAGES_DIR, file),
          matches,
        });
      }
    }

    const errorMessage = filesWithTsIgnore
      .map(f => `${f.file}:\n${f.matches.map(m => `    Line ${m.line}: ${m.match}`).join('\n')}`)
      .join('\n\n');

    expect(filesWithTsIgnore, `Found @ts-ignore comments in source files:\n\n${errorMessage}`).toHaveLength(0);
  });

  it('should not have @ts-nocheck comments in any source files', () => {
    const sourceFiles = getSourceFiles(path.join(PACKAGES_DIR, 'do/src'))
      .concat(getSourceFiles(path.join(PACKAGES_DIR, 'api/src')));

    const filesWithTsNocheck: Array<{ file: string; matches: Array<{ line: number; match: string }> }> = [];

    for (const file of sourceFiles) {
      const content = fs.readFileSync(file, 'utf-8');
      const matches = findMatches(content, TS_NOCHECK_PATTERN);

      if (matches.length > 0) {
        filesWithTsNocheck.push({
          file: path.relative(PACKAGES_DIR, file),
          matches,
        });
      }
    }

    const errorMessage = filesWithTsNocheck
      .map(f => `${f.file}:\n${f.matches.map(m => `    Line ${m.line}: ${m.match}`).join('\n')}`)
      .join('\n\n');

    expect(filesWithTsNocheck, `Found @ts-nocheck comments in source files:\n\n${errorMessage}`).toHaveLength(0);
  });
});

describe('Type Safety - Strict Mode Compilation', () => {
  it('packages/do should have strict mode enabled', () => {
    const tsconfigPath = path.resolve(__dirname, '../packages/do/tsconfig.json');

    if (!fs.existsSync(tsconfigPath)) {
      throw new Error(`tsconfig.json not found: ${tsconfigPath}`);
    }

    const tsconfig = JSON.parse(fs.readFileSync(tsconfigPath, 'utf-8'));

    expect(tsconfig.compilerOptions?.strict, 'packages/do should have strict: true in tsconfig.json').toBe(true);
  });

  it('packages/api should have strict mode enabled', () => {
    const tsconfigPath = path.resolve(__dirname, '../packages/api/tsconfig.json');

    if (!fs.existsSync(tsconfigPath)) {
      throw new Error(`tsconfig.json not found: ${tsconfigPath}`);
    }

    const tsconfig = JSON.parse(fs.readFileSync(tsconfigPath, 'utf-8'));

    expect(tsconfig.compilerOptions?.strict, 'packages/api should have strict: true in tsconfig.json').toBe(true);
  });

  it('all packages should have strict mode enabled', () => {
    const packageDirs = fs.readdirSync(PACKAGES_DIR, { withFileTypes: true })
      .filter(d => d.isDirectory() && !d.name.startsWith('.'))
      .map(d => d.name);

    const packagesWithoutStrict: string[] = [];

    for (const pkg of packageDirs) {
      const tsconfigPath = path.join(PACKAGES_DIR, pkg, 'tsconfig.json');

      if (!fs.existsSync(tsconfigPath)) {
        continue; // Skip packages without tsconfig
      }

      const tsconfig = JSON.parse(fs.readFileSync(tsconfigPath, 'utf-8'));

      if (tsconfig.compilerOptions?.strict !== true) {
        packagesWithoutStrict.push(pkg);
      }
    }

    expect(packagesWithoutStrict, `The following packages do not have strict: true:\n  ${packagesWithoutStrict.join('\n  ')}`).toHaveLength(0);
  });
});
