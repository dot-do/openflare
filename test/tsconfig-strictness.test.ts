/**
 * Test suite for TypeScript compiler strictness flags
 *
 * These tests verify that tsconfig.json has strict mode and other strictness
 * flags enabled to ensure maximum type safety across the codebase.
 *
 * RED PHASE: These tests should FAIL initially if strictness is not fully enabled.
 */

import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');

interface TsConfig {
  compilerOptions?: {
    strict?: boolean;
    noImplicitAny?: boolean;
    strictNullChecks?: boolean;
    strictFunctionTypes?: boolean;
    strictBindCallApply?: boolean;
    strictPropertyInitialization?: boolean;
    noImplicitThis?: boolean;
    useUnknownInCatchVariables?: boolean;
    alwaysStrict?: boolean;
    noUncheckedIndexedAccess?: boolean;
    noImplicitReturns?: boolean;
    noFallthroughCasesInSwitch?: boolean;
    noImplicitOverride?: boolean;
    exactOptionalPropertyTypes?: boolean;
    noPropertyAccessFromIndexSignature?: boolean;
    [key: string]: unknown;
  };
  extends?: string;
  [key: string]: unknown;
}

function readTsConfig(configPath: string): TsConfig {
  const content = readFileSync(configPath, 'utf-8');
  return JSON.parse(content) as TsConfig;
}

describe('TypeScript Compiler Strictness Flags', () => {
  describe('1. tsconfig.json exists and is valid', () => {
    it('should have a tsconfig.json file at the repository root', () => {
      const configPath = resolve(ROOT_DIR, 'tsconfig.json');
      expect(existsSync(configPath)).toBe(true);
    });

    it('should be valid JSON', () => {
      const configPath = resolve(ROOT_DIR, 'tsconfig.json');
      expect(() => {
        readTsConfig(configPath);
      }).not.toThrow();
    });

    it('should have compilerOptions defined', () => {
      const configPath = resolve(ROOT_DIR, 'tsconfig.json');
      const tsconfig = readTsConfig(configPath);
      expect(tsconfig.compilerOptions).toBeDefined();
    });
  });

  describe('2. Core strict mode is enabled', () => {
    it('should have strict: true set', () => {
      const configPath = resolve(ROOT_DIR, 'tsconfig.json');
      const tsconfig = readTsConfig(configPath);
      expect(tsconfig.compilerOptions?.strict).toBe(true);
    });
  });

  describe('3. Individual strict flags covered by strict: true', () => {
    // These are all enabled when strict: true is set
    // We verify they are not explicitly disabled

    it('should not explicitly disable noImplicitAny', () => {
      const configPath = resolve(ROOT_DIR, 'tsconfig.json');
      const tsconfig = readTsConfig(configPath);
      // If strict is true, noImplicitAny should not be explicitly false
      if (tsconfig.compilerOptions?.strict === true) {
        expect(tsconfig.compilerOptions?.noImplicitAny).not.toBe(false);
      }
    });

    it('should not explicitly disable strictNullChecks', () => {
      const configPath = resolve(ROOT_DIR, 'tsconfig.json');
      const tsconfig = readTsConfig(configPath);
      if (tsconfig.compilerOptions?.strict === true) {
        expect(tsconfig.compilerOptions?.strictNullChecks).not.toBe(false);
      }
    });

    it('should not explicitly disable strictFunctionTypes', () => {
      const configPath = resolve(ROOT_DIR, 'tsconfig.json');
      const tsconfig = readTsConfig(configPath);
      if (tsconfig.compilerOptions?.strict === true) {
        expect(tsconfig.compilerOptions?.strictFunctionTypes).not.toBe(false);
      }
    });

    it('should not explicitly disable strictBindCallApply', () => {
      const configPath = resolve(ROOT_DIR, 'tsconfig.json');
      const tsconfig = readTsConfig(configPath);
      if (tsconfig.compilerOptions?.strict === true) {
        expect(tsconfig.compilerOptions?.strictBindCallApply).not.toBe(false);
      }
    });

    it('should not explicitly disable strictPropertyInitialization', () => {
      const configPath = resolve(ROOT_DIR, 'tsconfig.json');
      const tsconfig = readTsConfig(configPath);
      if (tsconfig.compilerOptions?.strict === true) {
        expect(tsconfig.compilerOptions?.strictPropertyInitialization).not.toBe(false);
      }
    });

    it('should not explicitly disable noImplicitThis', () => {
      const configPath = resolve(ROOT_DIR, 'tsconfig.json');
      const tsconfig = readTsConfig(configPath);
      if (tsconfig.compilerOptions?.strict === true) {
        expect(tsconfig.compilerOptions?.noImplicitThis).not.toBe(false);
      }
    });

    it('should not explicitly disable useUnknownInCatchVariables', () => {
      const configPath = resolve(ROOT_DIR, 'tsconfig.json');
      const tsconfig = readTsConfig(configPath);
      if (tsconfig.compilerOptions?.strict === true) {
        expect(tsconfig.compilerOptions?.useUnknownInCatchVariables).not.toBe(false);
      }
    });

    it('should not explicitly disable alwaysStrict', () => {
      const configPath = resolve(ROOT_DIR, 'tsconfig.json');
      const tsconfig = readTsConfig(configPath);
      if (tsconfig.compilerOptions?.strict === true) {
        expect(tsconfig.compilerOptions?.alwaysStrict).not.toBe(false);
      }
    });
  });

  describe('4. Additional strictness flags (beyond strict: true)', () => {
    // These flags provide additional type safety beyond what strict: true enables

    it('should have noUncheckedIndexedAccess enabled for safer array/object access', () => {
      const configPath = resolve(ROOT_DIR, 'tsconfig.json');
      const tsconfig = readTsConfig(configPath);
      expect(tsconfig.compilerOptions?.noUncheckedIndexedAccess).toBe(true);
    });

    it('should have noImplicitReturns enabled to catch missing return statements', () => {
      const configPath = resolve(ROOT_DIR, 'tsconfig.json');
      const tsconfig = readTsConfig(configPath);
      expect(tsconfig.compilerOptions?.noImplicitReturns).toBe(true);
    });

    it('should have noFallthroughCasesInSwitch enabled to prevent switch fallthrough bugs', () => {
      const configPath = resolve(ROOT_DIR, 'tsconfig.json');
      const tsconfig = readTsConfig(configPath);
      expect(tsconfig.compilerOptions?.noFallthroughCasesInSwitch).toBe(true);
    });

    it('should have noImplicitOverride enabled for explicit override declarations', () => {
      const configPath = resolve(ROOT_DIR, 'tsconfig.json');
      const tsconfig = readTsConfig(configPath);
      expect(tsconfig.compilerOptions?.noImplicitOverride).toBe(true);
    });
  });

  describe('5. Optional but recommended strictness flags', () => {
    // These are stricter flags that may be too restrictive for some codebases
    // but are recommended for maximum type safety

    it('should consider enabling exactOptionalPropertyTypes for stricter optional handling', () => {
      const configPath = resolve(ROOT_DIR, 'tsconfig.json');
      const tsconfig = readTsConfig(configPath);
      // This is a stricter check - optional property cannot be set to undefined explicitly
      // It's recommended but may require codebase changes
      const isEnabled = tsconfig.compilerOptions?.exactOptionalPropertyTypes === true;
      expect(isEnabled).toBe(true);
    });

    it('should consider enabling noPropertyAccessFromIndexSignature for explicit bracket notation', () => {
      const configPath = resolve(ROOT_DIR, 'tsconfig.json');
      const tsconfig = readTsConfig(configPath);
      // This requires bracket notation for index signature access
      // It's recommended but may be too strict for some codebases
      const isEnabled = tsconfig.compilerOptions?.noPropertyAccessFromIndexSignature === true;
      expect(isEnabled).toBe(true);
    });
  });

  describe('6. Overall strictness score', () => {
    it('should have at least 80% of recommended strictness flags enabled', () => {
      const configPath = resolve(ROOT_DIR, 'tsconfig.json');
      const tsconfig = readTsConfig(configPath);
      const opts = tsconfig.compilerOptions || {};

      // Count enabled flags
      const strictnessFlags = [
        { name: 'strict', value: opts.strict === true },
        { name: 'noUncheckedIndexedAccess', value: opts.noUncheckedIndexedAccess === true },
        { name: 'noImplicitReturns', value: opts.noImplicitReturns === true },
        { name: 'noFallthroughCasesInSwitch', value: opts.noFallthroughCasesInSwitch === true },
        { name: 'noImplicitOverride', value: opts.noImplicitOverride === true },
        { name: 'exactOptionalPropertyTypes', value: opts.exactOptionalPropertyTypes === true },
        { name: 'noPropertyAccessFromIndexSignature', value: opts.noPropertyAccessFromIndexSignature === true },
      ];

      const enabledCount = strictnessFlags.filter(f => f.value).length;
      const totalCount = strictnessFlags.length;
      const score = (enabledCount / totalCount) * 100;

      // Report which flags are missing
      const missingFlags = strictnessFlags.filter(f => !f.value).map(f => f.name);
      if (missingFlags.length > 0) {
        console.log(`Missing strictness flags: ${missingFlags.join(', ')}`);
      }

      expect(score).toBeGreaterThanOrEqual(80);
    });

    it('should have all critical strictness flags enabled', () => {
      const configPath = resolve(ROOT_DIR, 'tsconfig.json');
      const tsconfig = readTsConfig(configPath);
      const opts = tsconfig.compilerOptions || {};

      // These are the most critical flags that should never be disabled
      const criticalFlags = {
        strict: opts.strict === true,
        noUncheckedIndexedAccess: opts.noUncheckedIndexedAccess === true,
        noImplicitReturns: opts.noImplicitReturns === true,
      };

      const allCriticalEnabled = Object.values(criticalFlags).every(Boolean);

      if (!allCriticalEnabled) {
        const missingCritical = Object.entries(criticalFlags)
          .filter(([_, enabled]) => !enabled)
          .map(([name]) => name);
        console.log(`Missing critical flags: ${missingCritical.join(', ')}`);
      }

      expect(allCriticalEnabled).toBe(true);
    });
  });
});
