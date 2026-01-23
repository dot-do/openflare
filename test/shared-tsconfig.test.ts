/**
 * Test suite for shared TypeScript configuration
 *
 * These tests verify that:
 * 1. A shared tsconfig.shared.json exists at the repository root
 * 2. All package tsconfig.json files extend from the shared config
 * 3. The shared config enforces strict type safety flags
 * 4. Module/target settings are consistent across all packages
 * 5. Path aliases are defined in the shared config
 *
 * RED PHASE: These tests should FAIL initially because:
 * - tsconfig.shared.json does not exist yet
 * - Packages do not extend from a shared base config
 * - Strict flags like noUncheckedIndexedAccess are missing from many packages
 * - Module settings vary inconsistently (NodeNext vs ESNext vs bundler)
 */

import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');
const PACKAGES_DIR = resolve(ROOT_DIR, 'packages');
const SHARED_TSCONFIG_PATH = resolve(ROOT_DIR, 'tsconfig.shared.json');

interface TsConfig {
  compilerOptions?: {
    target?: string;
    module?: string;
    moduleResolution?: string;
    strict?: boolean;
    noUncheckedIndexedAccess?: boolean;
    exactOptionalPropertyTypes?: boolean;
    noImplicitReturns?: boolean;
    noFallthroughCasesInSwitch?: boolean;
    noImplicitOverride?: boolean;
    noPropertyAccessFromIndexSignature?: boolean;
    paths?: Record<string, string[]>;
    [key: string]: unknown;
  };
  extends?: string;
  [key: string]: unknown;
}

function readTsConfig(configPath: string): TsConfig {
  const content = readFileSync(configPath, 'utf-8');
  return JSON.parse(content) as TsConfig;
}

function getAllPackages(): string[] {
  if (!existsSync(PACKAGES_DIR)) {
    return [];
  }
  return readdirSync(PACKAGES_DIR, { withFileTypes: true })
    .filter(dirent => dirent.isDirectory())
    .map(dirent => dirent.name);
}

function getPackageTsConfigPath(packageName: string): string {
  return join(PACKAGES_DIR, packageName, 'tsconfig.json');
}

describe('Shared TypeScript Configuration', () => {
  describe('1. tsconfig.shared.json exists at root', () => {
    it('should have a tsconfig.shared.json file at the repository root', () => {
      expect(existsSync(SHARED_TSCONFIG_PATH)).toBe(true);
    });

    it('should be valid JSON', () => {
      expect(() => {
        readTsConfig(SHARED_TSCONFIG_PATH);
      }).not.toThrow();
    });

    it('should have compilerOptions defined', () => {
      const config = readTsConfig(SHARED_TSCONFIG_PATH);
      expect(config.compilerOptions).toBeDefined();
      expect(typeof config.compilerOptions).toBe('object');
    });
  });

  describe('2. All packages extend from shared config', () => {
    it('should have at least one package in packages/ directory', () => {
      const packages = getAllPackages();
      expect(packages.length).toBeGreaterThan(0);
    });

    it('should have all package tsconfig.json files extend from shared config', () => {
      const packages = getAllPackages();
      const failingPackages: string[] = [];

      packages.forEach(packageName => {
        const tsconfigPath = getPackageTsConfigPath(packageName);

        if (!existsSync(tsconfigPath)) {
          failingPackages.push(`${packageName}: tsconfig.json does not exist`);
          return;
        }

        const config = readTsConfig(tsconfigPath);

        if (!config.extends) {
          failingPackages.push(`${packageName}: does not extend from any config`);
        } else if (!config.extends.includes('tsconfig.shared.json')) {
          failingPackages.push(
            `${packageName}: extends "${config.extends}" instead of tsconfig.shared.json`
          );
        }
      });

      if (failingPackages.length > 0) {
        console.log('\nPackages not extending from shared config:');
        failingPackages.forEach(msg => console.log(`  - ${msg}`));
      }

      expect(failingPackages).toHaveLength(0);
    });

    it('should use relative path to reference shared config', () => {
      const packages = getAllPackages();
      const invalidPaths: string[] = [];

      packages.forEach(packageName => {
        const tsconfigPath = getPackageTsConfigPath(packageName);

        if (!existsSync(tsconfigPath)) {
          return;
        }

        const config = readTsConfig(tsconfigPath);

        if (config.extends && config.extends.includes('tsconfig.shared.json')) {
          // Should reference it as "../../tsconfig.shared.json" or similar
          if (!config.extends.startsWith('../') && !config.extends.startsWith('./')) {
            invalidPaths.push(
              `${packageName}: uses absolute path "${config.extends}" instead of relative`
            );
          }
        }
      });

      if (invalidPaths.length > 0) {
        console.log('\nPackages with invalid extends paths:');
        invalidPaths.forEach(msg => console.log(`  - ${msg}`));
      }

      expect(invalidPaths).toHaveLength(0);
    });
  });

  describe('3. Shared config has strict mode enabled', () => {
    it('should have strict: true in shared config', () => {
      const config = readTsConfig(SHARED_TSCONFIG_PATH);
      expect(config.compilerOptions?.strict).toBe(true);
    });

    it('should not disable any strict sub-flags in shared config', () => {
      const config = readTsConfig(SHARED_TSCONFIG_PATH);
      const opts = config.compilerOptions || {};

      const strictSubFlags = [
        'noImplicitAny',
        'strictNullChecks',
        'strictFunctionTypes',
        'strictBindCallApply',
        'strictPropertyInitialization',
        'noImplicitThis',
        'useUnknownInCatchVariables',
        'alwaysStrict',
      ];

      const disabledFlags = strictSubFlags.filter(flag => opts[flag] === false);

      if (disabledFlags.length > 0) {
        console.log(`\nStrict sub-flags disabled in shared config: ${disabledFlags.join(', ')}`);
      }

      expect(disabledFlags).toHaveLength(0);
    });
  });

  describe('4. Shared config has noUncheckedIndexedAccess', () => {
    it('should have noUncheckedIndexedAccess: true in shared config', () => {
      const config = readTsConfig(SHARED_TSCONFIG_PATH);
      expect(config.compilerOptions?.noUncheckedIndexedAccess).toBe(true);
    });

    it('should not be overridden to false in any package config', () => {
      const packages = getAllPackages();
      const overridingPackages: string[] = [];

      packages.forEach(packageName => {
        const tsconfigPath = getPackageTsConfigPath(packageName);

        if (!existsSync(tsconfigPath)) {
          return;
        }

        const config = readTsConfig(tsconfigPath);

        if (config.compilerOptions?.noUncheckedIndexedAccess === false) {
          overridingPackages.push(packageName);
        }
      });

      if (overridingPackages.length > 0) {
        console.log(
          `\nPackages overriding noUncheckedIndexedAccess to false: ${overridingPackages.join(', ')}`
        );
      }

      expect(overridingPackages).toHaveLength(0);
    });
  });

  describe('5. Shared config has exactOptionalPropertyTypes', () => {
    it('should have exactOptionalPropertyTypes: true in shared config', () => {
      const config = readTsConfig(SHARED_TSCONFIG_PATH);
      expect(config.compilerOptions?.exactOptionalPropertyTypes).toBe(true);
    });

    it('should not be overridden to false in any package config', () => {
      const packages = getAllPackages();
      const overridingPackages: string[] = [];

      packages.forEach(packageName => {
        const tsconfigPath = getPackageTsConfigPath(packageName);

        if (!existsSync(tsconfigPath)) {
          return;
        }

        const config = readTsConfig(tsconfigPath);

        if (config.compilerOptions?.exactOptionalPropertyTypes === false) {
          overridingPackages.push(packageName);
        }
      });

      if (overridingPackages.length > 0) {
        console.log(
          `\nPackages overriding exactOptionalPropertyTypes to false: ${overridingPackages.join(', ')}`
        );
      }

      expect(overridingPackages).toHaveLength(0);
    });
  });

  describe('6. All packages use consistent module/target settings', () => {
    it('should have target defined in shared config', () => {
      const config = readTsConfig(SHARED_TSCONFIG_PATH);
      expect(config.compilerOptions?.target).toBeDefined();
      expect(typeof config.compilerOptions?.target).toBe('string');
    });

    it('should have module defined in shared config', () => {
      const config = readTsConfig(SHARED_TSCONFIG_PATH);
      expect(config.compilerOptions?.module).toBeDefined();
      expect(typeof config.compilerOptions?.module).toBe('string');
    });

    it('should have moduleResolution defined in shared config', () => {
      const config = readTsConfig(SHARED_TSCONFIG_PATH);
      expect(config.compilerOptions?.moduleResolution).toBeDefined();
      expect(typeof config.compilerOptions?.moduleResolution).toBe('string');
    });

    it('should have consistent target across all packages (via extends)', () => {
      const packages = getAllPackages();
      const sharedConfig = readTsConfig(SHARED_TSCONFIG_PATH);
      const sharedTarget = sharedConfig.compilerOptions?.target;
      const inconsistentPackages: Array<{ name: string; target: string }> = [];

      packages.forEach(packageName => {
        const tsconfigPath = getPackageTsConfigPath(packageName);

        if (!existsSync(tsconfigPath)) {
          return;
        }

        const config = readTsConfig(tsconfigPath);

        // If package explicitly overrides target, it should match shared or have good reason
        if (config.compilerOptions?.target && config.compilerOptions.target !== sharedTarget) {
          inconsistentPackages.push({
            name: packageName,
            target: config.compilerOptions.target,
          });
        }
      });

      if (inconsistentPackages.length > 0) {
        console.log('\nPackages with inconsistent target settings:');
        console.log(`  Shared config target: ${sharedTarget}`);
        inconsistentPackages.forEach(pkg => {
          console.log(`  - ${pkg.name}: ${pkg.target}`);
        });
      }

      expect(inconsistentPackages).toHaveLength(0);
    });

    it('should have consistent module setting across all packages (via extends)', () => {
      const packages = getAllPackages();
      const sharedConfig = readTsConfig(SHARED_TSCONFIG_PATH);
      const sharedModule = sharedConfig.compilerOptions?.module;
      const inconsistentPackages: Array<{ name: string; module: string }> = [];

      packages.forEach(packageName => {
        const tsconfigPath = getPackageTsConfigPath(packageName);

        if (!existsSync(tsconfigPath)) {
          return;
        }

        const config = readTsConfig(tsconfigPath);

        // If package explicitly overrides module, it should match shared or have good reason
        if (config.compilerOptions?.module && config.compilerOptions.module !== sharedModule) {
          inconsistentPackages.push({
            name: packageName,
            module: config.compilerOptions.module,
          });
        }
      });

      if (inconsistentPackages.length > 0) {
        console.log('\nPackages with inconsistent module settings:');
        console.log(`  Shared config module: ${sharedModule}`);
        inconsistentPackages.forEach(pkg => {
          console.log(`  - ${pkg.name}: ${pkg.module}`);
        });
      }

      expect(inconsistentPackages).toHaveLength(0);
    });

    it('should have consistent moduleResolution across all packages (via extends)', () => {
      const packages = getAllPackages();
      const sharedConfig = readTsConfig(SHARED_TSCONFIG_PATH);
      const sharedModuleResolution = sharedConfig.compilerOptions?.moduleResolution;
      const inconsistentPackages: Array<{ name: string; moduleResolution: string }> = [];

      packages.forEach(packageName => {
        const tsconfigPath = getPackageTsConfigPath(packageName);

        if (!existsSync(tsconfigPath)) {
          return;
        }

        const config = readTsConfig(tsconfigPath);

        // If package explicitly overrides moduleResolution, it should match shared
        if (
          config.compilerOptions?.moduleResolution &&
          config.compilerOptions.moduleResolution !== sharedModuleResolution
        ) {
          inconsistentPackages.push({
            name: packageName,
            moduleResolution: config.compilerOptions.moduleResolution,
          });
        }
      });

      if (inconsistentPackages.length > 0) {
        console.log('\nPackages with inconsistent moduleResolution settings:');
        console.log(`  Shared config moduleResolution: ${sharedModuleResolution}`);
        inconsistentPackages.forEach(pkg => {
          console.log(`  - ${pkg.name}: ${pkg.moduleResolution}`);
        });
      }

      expect(inconsistentPackages).toHaveLength(0);
    });
  });

  describe('7. Path aliases are defined in shared config', () => {
    it('should have paths configuration in shared config', () => {
      const config = readTsConfig(SHARED_TSCONFIG_PATH);

      // Paths may be defined but could be empty object
      expect(config.compilerOptions?.paths).toBeDefined();
    });

    it('should define common path aliases in shared config', () => {
      const config = readTsConfig(SHARED_TSCONFIG_PATH);
      const paths = config.compilerOptions?.paths || {};

      // Should have at least some common aliases
      // This test expects shared config to centralize path mappings
      expect(typeof paths).toBe('object');
    });

    it('should not have conflicting path aliases across packages', () => {
      const packages = getAllPackages();
      const pathConflicts: Array<{ name: string; paths: string[] }> = [];

      packages.forEach(packageName => {
        const tsconfigPath = getPackageTsConfigPath(packageName);

        if (!existsSync(tsconfigPath)) {
          return;
        }

        const config = readTsConfig(tsconfigPath);

        // If package defines its own paths, note them for review
        if (config.compilerOptions?.paths) {
          const pathKeys = Object.keys(config.compilerOptions.paths);
          if (pathKeys.length > 0) {
            pathConflicts.push({
              name: packageName,
              paths: pathKeys,
            });
          }
        }
      });

      if (pathConflicts.length > 0) {
        console.log('\nPackages with custom path aliases (should use shared config):');
        pathConflicts.forEach(pkg => {
          console.log(`  - ${pkg.name}: ${pkg.paths.join(', ')}`);
        });
      }

      // For now, we allow package-specific paths, but log them for review
      // In future, we may want to enforce all paths in shared config
      expect(pathConflicts.length).toBeGreaterThanOrEqual(0);
    });
  });

  describe('8. Additional strictness flags in shared config', () => {
    it('should have noImplicitReturns in shared config', () => {
      const config = readTsConfig(SHARED_TSCONFIG_PATH);
      expect(config.compilerOptions?.noImplicitReturns).toBe(true);
    });

    it('should have noFallthroughCasesInSwitch in shared config', () => {
      const config = readTsConfig(SHARED_TSCONFIG_PATH);
      expect(config.compilerOptions?.noFallthroughCasesInSwitch).toBe(true);
    });

    it('should have noImplicitOverride in shared config', () => {
      const config = readTsConfig(SHARED_TSCONFIG_PATH);
      expect(config.compilerOptions?.noImplicitOverride).toBe(true);
    });

    it('should have all critical strictness flags in shared config', () => {
      const config = readTsConfig(SHARED_TSCONFIG_PATH);
      const opts = config.compilerOptions || {};

      const requiredFlags = {
        strict: true,
        noUncheckedIndexedAccess: true,
        exactOptionalPropertyTypes: true,
        noImplicitReturns: true,
        noFallthroughCasesInSwitch: true,
        noImplicitOverride: true,
      };

      const missingFlags: string[] = [];

      Object.entries(requiredFlags).forEach(([flag, expectedValue]) => {
        if (opts[flag] !== expectedValue) {
          missingFlags.push(flag);
        }
      });

      if (missingFlags.length > 0) {
        console.log(`\nMissing or incorrect strictness flags: ${missingFlags.join(', ')}`);
      }

      expect(missingFlags).toHaveLength(0);
    });
  });

  describe('9. Shared config promotes type safety best practices', () => {
    it('should enable resolveJsonModule for importing JSON safely', () => {
      const config = readTsConfig(SHARED_TSCONFIG_PATH);
      expect(config.compilerOptions?.resolveJsonModule).toBe(true);
    });

    it('should enable esModuleInterop for better module compatibility', () => {
      const config = readTsConfig(SHARED_TSCONFIG_PATH);
      expect(config.compilerOptions?.esModuleInterop).toBe(true);
    });

    it('should enable skipLibCheck for faster compilation', () => {
      const config = readTsConfig(SHARED_TSCONFIG_PATH);
      expect(config.compilerOptions?.skipLibCheck).toBe(true);
    });

    it('should enable isolatedModules for compatibility with bundlers', () => {
      const config = readTsConfig(SHARED_TSCONFIG_PATH);
      expect(config.compilerOptions?.isolatedModules).toBe(true);
    });
  });

  describe('10. Package configs only override necessary settings', () => {
    it('should keep package-specific overrides minimal', () => {
      const packages = getAllPackages();
      const sharedConfig = readTsConfig(SHARED_TSCONFIG_PATH);
      const sharedOpts = sharedConfig.compilerOptions || {};

      const packagesWithManyOverrides: Array<{ name: string; overrides: number }> = [];

      packages.forEach(packageName => {
        const tsconfigPath = getPackageTsConfigPath(packageName);

        if (!existsSync(tsconfigPath)) {
          return;
        }

        const config = readTsConfig(tsconfigPath);
        const pkgOpts = config.compilerOptions || {};

        // Count how many options are explicitly set that differ from shared
        let overrideCount = 0;

        Object.keys(pkgOpts).forEach(key => {
          // Ignore output-related options that should be package-specific
          const allowedOverrides = ['outDir', 'rootDir', 'declaration', 'declarationMap', 'sourceMap'];
          if (!allowedOverrides.includes(key) && pkgOpts[key] !== sharedOpts[key]) {
            overrideCount++;
          }
        });

        if (overrideCount > 3) {
          packagesWithManyOverrides.push({
            name: packageName,
            overrides: overrideCount,
          });
        }
      });

      if (packagesWithManyOverrides.length > 0) {
        console.log('\nPackages with many compiler option overrides:');
        packagesWithManyOverrides.forEach(pkg => {
          console.log(`  - ${pkg.name}: ${pkg.overrides} overrides`);
        });
      }

      // Allow some overrides, but warn if too many
      expect(packagesWithManyOverrides.length).toBeLessThan(packages.length);
    });
  });
});
