/**
 * Test suite for root-level vitest workspace configuration
 *
 * These tests verify that the monorepo has a properly configured root vitest config
 * that enables running all package tests from the root and aggregating coverage.
 *
 * RED PHASE: These tests should FAIL initially because the root vitest.config.ts
 * does not exist yet.
 */

import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');

describe('Root Vitest Workspace Configuration', () => {
  describe('1. Root vitest.config.ts exists', () => {
    it('should have a vitest.config.ts file at the repository root', () => {
      const configPath = resolve(ROOT_DIR, 'vitest.config.ts');
      expect(existsSync(configPath)).toBe(true);
    });

    it('should have a valid TypeScript config file', () => {
      const configPath = resolve(ROOT_DIR, 'vitest.config.ts');
      expect(() => {
        readFileSync(configPath, 'utf-8');
      }).not.toThrow();
    });
  });

  describe('2. Config has workspace property listing all packages', () => {
    it('should define a workspace configuration', async () => {
      const configPath = resolve(ROOT_DIR, 'vitest.config.ts');
      const configContent = readFileSync(configPath, 'utf-8');

      // Check that the config contains workspace-related configuration
      expect(configContent).toMatch(/workspace/i);
    });

    it('should include all packages in the workspace', async () => {
      const configPath = resolve(ROOT_DIR, 'vitest.config.ts');
      const configContent = readFileSync(configPath, 'utf-8');

      // The workspace config should reference packages directory
      expect(configContent).toMatch(/packages/);
    });

    it('should use vitest workspace pattern or array', async () => {
      const configPath = resolve(ROOT_DIR, 'vitest.config.ts');
      const configContent = readFileSync(configPath, 'utf-8');

      // Should have defineWorkspace or workspace array pattern
      const hasWorkspacePattern =
        configContent.includes('defineWorkspace') ||
        configContent.includes("'packages/*'") ||
        configContent.includes('"packages/*"') ||
        configContent.includes('packages/**');

      expect(hasWorkspacePattern).toBe(true);
    });
  });

  describe('3. Running npm test from root executes all package tests', () => {
    it('should have a test script in root package.json', () => {
      const packageJsonPath = resolve(ROOT_DIR, 'package.json');
      const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf-8'));

      expect(packageJson.scripts).toBeDefined();
      expect(packageJson.scripts.test).toBeDefined();
    });

    it('should use vitest in the test script', () => {
      const packageJsonPath = resolve(ROOT_DIR, 'package.json');
      const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf-8'));

      expect(packageJson.scripts.test).toMatch(/vitest/);
    });

    it('should have vitest as a devDependency', () => {
      const packageJsonPath = resolve(ROOT_DIR, 'package.json');
      const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf-8'));

      const hasVitest =
        packageJson.devDependencies?.vitest ||
        packageJson.dependencies?.vitest;

      expect(hasVitest).toBeDefined();
    });
  });

  describe('4. Coverage reporting is configured', () => {
    it('should have coverage configuration in vitest config', () => {
      const configPath = resolve(ROOT_DIR, 'vitest.config.ts');
      const configContent = readFileSync(configPath, 'utf-8');

      expect(configContent).toMatch(/coverage/i);
    });

    it('should specify coverage provider', () => {
      const configPath = resolve(ROOT_DIR, 'vitest.config.ts');
      const configContent = readFileSync(configPath, 'utf-8');

      // Should have a coverage provider (v8 or istanbul)
      const hasProvider =
        configContent.includes('v8') ||
        configContent.includes('istanbul') ||
        configContent.includes('provider');

      expect(hasProvider).toBe(true);
    });

    it('should configure coverage reporters', () => {
      const configPath = resolve(ROOT_DIR, 'vitest.config.ts');
      const configContent = readFileSync(configPath, 'utf-8');

      // Should have reporter configuration
      const hasReporter =
        configContent.includes('reporter') ||
        configContent.includes('text') ||
        configContent.includes('html') ||
        configContent.includes('json');

      expect(hasReporter).toBe(true);
    });
  });

  describe('5. Test results are aggregated across packages', () => {
    it('should configure test result aggregation', () => {
      const configPath = resolve(ROOT_DIR, 'vitest.config.ts');
      const configContent = readFileSync(configPath, 'utf-8');

      // The workspace config should allow merging results
      // This is typically done via workspace config or reporters
      const hasAggregation =
        configContent.includes('workspace') ||
        configContent.includes('reporter') ||
        configContent.includes('merge');

      expect(hasAggregation).toBe(true);
    });

    it('should support generating combined test reports', () => {
      const configPath = resolve(ROOT_DIR, 'vitest.config.ts');
      const configContent = readFileSync(configPath, 'utf-8');

      // Should have some form of report output configuration
      const hasReportConfig =
        configContent.includes('outputFile') ||
        configContent.includes('reportsDirectory') ||
        configContent.includes('reporter');

      expect(hasReportConfig).toBe(true);
    });

    it('should have vitest.workspace.ts or workspace config for multi-package testing', () => {
      const workspaceConfigPath = resolve(ROOT_DIR, 'vitest.workspace.ts');
      const mainConfigPath = resolve(ROOT_DIR, 'vitest.config.ts');

      const hasWorkspaceFile = existsSync(workspaceConfigPath);
      const mainConfigHasWorkspace = existsSync(mainConfigPath)
        ? readFileSync(mainConfigPath, 'utf-8').includes('workspace')
        : false;

      expect(hasWorkspaceFile || mainConfigHasWorkspace).toBe(true);
    });
  });
});
