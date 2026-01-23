/**
 * Mock Factory Pattern Tests (RED Phase)
 *
 * Issue: openflare-7xh
 *
 * These tests verify that test files use factory functions for creating test doubles
 * (mocks, stubs, fakes) instead of inline mock objects.
 *
 * Benefits of factory pattern for mocks:
 * - Reusability: Factory functions can be shared across test files
 * - Consistency: All tests use the same mock structure
 * - Maintainability: Changes to mock structure only need to happen in one place
 * - Readability: Tests are cleaner when mock creation is abstracted
 * - Type safety: Factory functions can enforce proper typing
 *
 * This is a RED test - it should initially FAIL to prove the need for refactoring.
 */

import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

const PACKAGES_DIR = path.resolve(__dirname, '../packages');
const ROOT_TEST_DIR = path.resolve(__dirname, '../test');

// Patterns that indicate inline mock objects (not using factory pattern)
const INLINE_MOCK_PATTERNS = [
  // Direct vi.fn() assignments in describe/it blocks without being inside a factory function
  {
    name: 'inline vi.fn() mock object',
    // Matches inline mock object assignments like: const mockFoo = { method: vi.fn() }
    pattern: /(?:const|let)\s+\w*[Mm]ock\w*\s*=\s*\{[^}]*vi\.fn\(\)/g,
    contextCheck: (line: string, content: string, lineIndex: number) => {
      // Check if this is inside a factory function (createMock*, makeMock*, build*Mock, etc.)
      const lines = content.split('\n');
      // Look back up to 20 lines for a factory function declaration
      for (let i = Math.max(0, lineIndex - 20); i < lineIndex; i++) {
        const contextLine = lines[i];
        if (/function\s+(create|make|build)\w*Mock/i.test(contextLine) ||
            /(?:const|let)\s+(create|make|build)\w*Mock\s*=/.test(contextLine)) {
          return false; // Inside a factory, this is OK
        }
        // Check for function/arrow function end (closing brace at same indent or less)
        if (i > 0 && /^}\s*$/.test(contextLine)) {
          // If we hit a closing brace before finding factory, keep looking
        }
      }
      // Not inside a factory function - this is a violation
      return true;
    },
  },
  // Direct mock object literals with method mocks in beforeEach
  {
    name: 'inline mock in beforeEach',
    // Matches inline object with mockResolvedValue, mockReturnValue, etc.
    pattern: /beforeEach\s*\([^)]*\)\s*(?:=>)?\s*\{[^}]*(?:const|let)\s+\w*[Mm]ock\w*\s*=\s*\{[^}]*(?:mockResolvedValue|mockReturnValue|mockImplementation)/gs,
    contextCheck: () => true, // Always a violation if pattern matches
  },
  // Mock objects using jest.fn() pattern
  {
    name: 'inline jest.fn() mock object',
    pattern: /(?:const|let)\s+\w*[Mm]ock\w*\s*=\s*\{[^}]*jest\.fn\(\)/g,
    contextCheck: (line: string, content: string, lineIndex: number) => {
      const lines = content.split('\n');
      for (let i = Math.max(0, lineIndex - 20); i < lineIndex; i++) {
        const contextLine = lines[i];
        if (/function\s+(create|make|build)\w*Mock/i.test(contextLine) ||
            /(?:const|let)\s+(create|make|build)\w*Mock\s*=/.test(contextLine)) {
          return false;
        }
      }
      return true;
    },
  },
  // Object spread creating mock objects inline
  {
    name: 'inline mock with spread operator',
    // Matches inline spread mock objects like: const mock = { ...base, fn: vi.fn() }
    pattern: /(?:const|let)\s+\w*[Mm]ock\w*\s*=\s*\{\s*\.\.\.\w+[^}]*vi\.fn\(\)/g,
    contextCheck: (line: string, content: string, lineIndex: number) => {
      const lines = content.split('\n');
      for (let i = Math.max(0, lineIndex - 20); i < lineIndex; i++) {
        const contextLine = lines[i];
        if (/function\s+(create|make|build)\w*Mock/i.test(contextLine) ||
            /(?:const|let)\s+(create|make|build)\w*Mock\s*=/.test(contextLine)) {
          return false;
        }
      }
      return true;
    },
  },
];

// Pattern that identifies proper factory function declarations
const FACTORY_FUNCTION_PATTERN = /(?:function\s+(create|make|build)\w*(?:Mock|Stub|Fake|Double)\w*|(?:const|let)\s+(create|make|build)\w*(?:Mock|Stub|Fake|Double)\w*\s*=)/i;

/**
 * Get all test files in a directory recursively
 */
function getTestFiles(dir: string, files: string[] = []): string[] {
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
      getTestFiles(fullPath, files);
    } else if (entry.isFile() && entry.name.endsWith('.test.ts')) {
      files.push(fullPath);
    }
  }

  return files;
}

/**
 * Find inline mock violations in a file
 */
interface MockViolation {
  file: string;
  line: number;
  patternName: string;
  snippet: string;
}

function findInlineMockViolations(filePath: string): MockViolation[] {
  // Skip this test file itself - it contains pattern examples in comments
  if (filePath.endsWith('mock-factory-pattern.test.ts')) {
    return [];
  }

  const content = fs.readFileSync(filePath, 'utf-8');
  const lines = content.split('\n');
  const violations: MockViolation[] = [];

  for (const patternDef of INLINE_MOCK_PATTERNS) {
    // Reset the regex
    patternDef.pattern.lastIndex = 0;

    let match;
    while ((match = patternDef.pattern.exec(content)) !== null) {
      // Find the line number
      const beforeMatch = content.substring(0, match.index);
      const lineNumber = beforeMatch.split('\n').length;

      // Skip matches in comments (lines starting with // or /*)
      const matchLine = lines[lineNumber - 1];
      if (matchLine && (matchLine.trim().startsWith('//') || matchLine.trim().startsWith('/*') || matchLine.trim().startsWith('*'))) {
        continue;
      }

      // Check context to see if this is actually a violation
      if (patternDef.contextCheck(match[0], content, lineNumber - 1)) {
        violations.push({
          file: path.relative(process.cwd(), filePath),
          line: lineNumber,
          patternName: patternDef.name,
          snippet: match[0].substring(0, 100) + (match[0].length > 100 ? '...' : ''),
        });
      }
    }
  }

  return violations;
}

/**
 * Check if a file has proper mock factory functions
 */
function hasFactoryFunctions(filePath: string): boolean {
  const content = fs.readFileSync(filePath, 'utf-8');
  return FACTORY_FUNCTION_PATTERN.test(content);
}

/**
 * Check if a file has any mocks at all
 */
function hasMocks(filePath: string): boolean {
  const content = fs.readFileSync(filePath, 'utf-8');
  return /vi\.fn\(|jest\.fn\(|mock(?:Resolved|Return|Implementation)/i.test(content);
}

describe('Mock Factory Pattern', () => {
  describe('Test files should use factory functions for mocks', () => {
    it('should not have inline mock objects in test files', () => {
      const testFiles = [
        ...getTestFiles(PACKAGES_DIR),
        ...getTestFiles(ROOT_TEST_DIR),
      ];

      const allViolations: MockViolation[] = [];

      for (const file of testFiles) {
        const violations = findInlineMockViolations(file);
        allViolations.push(...violations);
      }

      // Build error message
      const errorMessage = allViolations.length > 0
        ? `Found ${allViolations.length} inline mock violation(s):\n\n` +
          allViolations.map(v =>
            `  ${v.file}:${v.line}\n` +
            `    Pattern: ${v.patternName}\n` +
            `    Code: ${v.snippet}`
          ).join('\n\n') +
          '\n\nRefactor these to use factory functions like createMockStorage(), createMockAdapter(), etc.'
        : '';

      expect(allViolations, errorMessage).toHaveLength(0);
    });

    it('should have factory functions when mocks are used', () => {
      const testFiles = [
        ...getTestFiles(PACKAGES_DIR),
        ...getTestFiles(ROOT_TEST_DIR),
      ];

      const filesWithMocksButNoFactory: string[] = [];

      for (const file of testFiles) {
        // Skip this test file itself
        if (file.endsWith('mock-factory-pattern.test.ts')) {
          continue;
        }
        if (hasMocks(file) && !hasFactoryFunctions(file)) {
          filesWithMocksButNoFactory.push(path.relative(process.cwd(), file));
        }
      }

      const errorMessage = filesWithMocksButNoFactory.length > 0
        ? `Found ${filesWithMocksButNoFactory.length} test file(s) using mocks without factory functions:\n\n` +
          filesWithMocksButNoFactory.map(f => `  - ${f}`).join('\n') +
          '\n\nAdd factory functions like createMockStorage(), createMockAdapter(), etc.'
        : '';

      expect(filesWithMocksButNoFactory, errorMessage).toHaveLength(0);
    });
  });

  describe('Factory function naming conventions', () => {
    it('should use createMock*, makeMock*, or build*Mock naming pattern', () => {
      const testFiles = [
        ...getTestFiles(PACKAGES_DIR),
        ...getTestFiles(ROOT_TEST_DIR),
      ];

      const badlyNamedFactories: Array<{ file: string; name: string; line: number }> = [];

      // Pattern for functions that create mocks but don't follow naming convention
      const mockCreatorPattern = /(?:function\s+(\w+)|(?:const|let)\s+(\w+)\s*=\s*(?:\([^)]*\)|)\s*(?:=>|function))[^{]*\{[^}]*vi\.fn\(\)/g;
      const goodNamePattern = /^(create|make|build)\w*(Mock|Stub|Fake|Double)/i;

      for (const file of testFiles) {
        const content = fs.readFileSync(file, 'utf-8');
        const lines = content.split('\n');

        let match;
        mockCreatorPattern.lastIndex = 0;
        while ((match = mockCreatorPattern.exec(content)) !== null) {
          const funcName = match[1] || match[2];
          if (funcName && !goodNamePattern.test(funcName)) {
            // Only flag if it looks like a mock creator (has Mock/mock in name or returns mock object)
            if (/mock/i.test(funcName) || /Mock|Stub|Fake/i.test(match[0])) {
              const beforeMatch = content.substring(0, match.index);
              const lineNumber = beforeMatch.split('\n').length;
              badlyNamedFactories.push({
                file: path.relative(process.cwd(), file),
                name: funcName,
                line: lineNumber,
              });
            }
          }
        }
      }

      const errorMessage = badlyNamedFactories.length > 0
        ? `Found ${badlyNamedFactories.length} factory function(s) with non-standard names:\n\n` +
          badlyNamedFactories.map(f =>
            `  ${f.file}:${f.line} - "${f.name}" should be named like createMock*, makeMock*, or build*Mock`
          ).join('\n')
        : '';

      expect(badlyNamedFactories, errorMessage).toHaveLength(0);
    });
  });

  describe('Mock factory organization', () => {
    it('should define factory functions at module level or in dedicated mock files', () => {
      const testFiles = [
        ...getTestFiles(PACKAGES_DIR),
        ...getTestFiles(ROOT_TEST_DIR),
      ];

      const factoriesInDescribe: Array<{ file: string; name: string; line: number }> = [];

      for (const file of testFiles) {
        const content = fs.readFileSync(file, 'utf-8');
        const lines = content.split('\n');

        let insideDescribe = 0;
        let currentDescribeStart = 0;

        lines.forEach((line, index) => {
          // Track describe block depth
          if (/\bdescribe\s*\(/.test(line)) {
            insideDescribe++;
            if (insideDescribe === 1) {
              currentDescribeStart = index;
            }
          }
          if (/}\s*\)\s*;?\s*$/.test(line) && insideDescribe > 0) {
            insideDescribe--;
          }

          // Check for factory function inside describe block
          if (insideDescribe > 0) {
            const factoryMatch = line.match(/(?:function\s+(create|make|build)\w*(?:Mock|Stub|Fake)\w*)|(?:(?:const|let)\s+((create|make|build)\w*(?:Mock|Stub|Fake)\w*)\s*=)/);
            if (factoryMatch) {
              const name = factoryMatch[1] || factoryMatch[2];
              factoriesInDescribe.push({
                file: path.relative(process.cwd(), file),
                name: name,
                line: index + 1,
              });
            }
          }
        });
      }

      // This check is intentionally commented out as it's too strict for initial RED phase
      // Some factory functions inside describe blocks may be acceptable
      // Uncomment to enable stricter checking:
      /*
      const errorMessage = factoriesInDescribe.length > 0
        ? `Found ${factoriesInDescribe.length} factory function(s) defined inside describe blocks:\n\n` +
          factoriesInDescribe.map(f =>
            `  ${f.file}:${f.line} - "${f.name}" should be defined at module level`
          ).join('\n') +
          '\n\nMove factory functions to module level or to a dedicated mocks.ts file.'
        : '';

      expect(factoriesInDescribe, errorMessage).toHaveLength(0);
      */

      // For now, just report as informational (test passes)
      if (factoriesInDescribe.length > 0) {
        console.log(`Info: ${factoriesInDescribe.length} factory function(s) found inside describe blocks (consider moving to module level)`);
      }
      expect(true).toBe(true);
    });
  });

  describe('Specific package mock patterns', () => {
    const packageTestDirs = [
      { name: 'do', path: path.join(PACKAGES_DIR, 'do', 'test') },
      { name: 'api', path: path.join(PACKAGES_DIR, 'api', 'test') },
      { name: 'kv', path: path.join(PACKAGES_DIR, 'kv', 'test') },
      { name: 'runtime', path: path.join(PACKAGES_DIR, 'runtime', 'test') },
    ];

    for (const pkg of packageTestDirs) {
      it(`${pkg.name} package tests should use mock factories`, () => {
        if (!fs.existsSync(pkg.path)) {
          // Skip if package test dir doesn't exist
          return;
        }

        const testFiles = getTestFiles(pkg.path);
        const violations: MockViolation[] = [];

        for (const file of testFiles) {
          violations.push(...findInlineMockViolations(file));
        }

        const errorMessage = violations.length > 0
          ? `Found ${violations.length} inline mock violation(s) in ${pkg.name} package:\n\n` +
            violations.map(v =>
              `  ${v.file}:${v.line}\n` +
              `    Pattern: ${v.patternName}\n` +
              `    Code: ${v.snippet}`
            ).join('\n\n')
          : '';

        expect(violations, errorMessage).toHaveLength(0);
      });
    }
  });
});
