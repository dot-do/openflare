/**
 * CI Pipeline Tests (RED Phase)
 *
 * These tests verify that a proper GitHub Actions CI/CD pipeline exists.
 * They should FAIL initially because the CI config doesn't exist yet.
 */

import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { parse as parseYaml } from 'yaml';

// Resolve to repo root - works from both /test and /packages/api/test
const ROOT_DIR = import.meta.dirname.includes('packages')
  ? join(import.meta.dirname, '..', '..', '..')
  : join(import.meta.dirname, '..');
const WORKFLOW_PATH = join(ROOT_DIR, '.github', 'workflows', 'test.yml');

// Expected packages that should be tested in the matrix
const EXPECTED_PACKAGES = [
  'api',
  'd1',
  'dev',
  'do',
  'kv',
  'queues',
  'r2',
  'runtime',
  'test',
  'tunnel',
  'workflows',
];

describe('GitHub Actions CI Pipeline', () => {
  describe('Workflow File', () => {
    it('should have .github/workflows/test.yml file', () => {
      expect(existsSync(WORKFLOW_PATH)).toBe(true);
    });
  });

  describe('Workflow Configuration', () => {
    let workflow: any;

    // This will throw if file doesn't exist, causing tests to fail (expected in RED phase)
    const loadWorkflow = () => {
      if (!existsSync(WORKFLOW_PATH)) {
        throw new Error(`Workflow file not found: ${WORKFLOW_PATH}`);
      }
      const content = readFileSync(WORKFLOW_PATH, 'utf-8');
      return parseYaml(content);
    };

    it('should trigger on pull_request events', () => {
      workflow = loadWorkflow();
      expect(workflow.on).toBeDefined();
      expect(workflow.on.pull_request).toBeDefined();
    });

    it('should have a test job defined', () => {
      workflow = loadWorkflow();
      expect(workflow.jobs).toBeDefined();
      expect(workflow.jobs.test).toBeDefined();
    });

    it('should use matrix strategy for packages', () => {
      workflow = loadWorkflow();
      const testJob = workflow.jobs?.test;
      expect(testJob?.strategy?.matrix).toBeDefined();
      expect(testJob?.strategy?.matrix?.package).toBeDefined();
      expect(Array.isArray(testJob?.strategy?.matrix?.package)).toBe(true);

      // Verify all expected packages are in the matrix
      const matrixPackages = testJob?.strategy?.matrix?.package || [];
      for (const pkg of EXPECTED_PACKAGES) {
        expect(matrixPackages).toContain(pkg);
      }
    });

    it('should run tests and fail if tests fail', () => {
      workflow = loadWorkflow();
      const testJob = workflow.jobs?.test;
      expect(testJob?.steps).toBeDefined();
      expect(Array.isArray(testJob?.steps)).toBe(true);

      // Find a step that runs tests
      const testStep = testJob?.steps?.find(
        (step: any) =>
          step.run?.includes('test') ||
          step.run?.includes('vitest') ||
          step.name?.toLowerCase().includes('test')
      );
      expect(testStep).toBeDefined();

      // Verify no continue-on-error for test step (should fail if tests fail)
      expect(testStep?.['continue-on-error']).not.toBe(true);
    });
  });
});
