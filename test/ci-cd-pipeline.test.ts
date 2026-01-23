/**
 * CI/CD Pipeline Tests (RED Phase)
 *
 * These tests verify that a proper GitHub Actions CI/CD pipeline exists.
 * They should FAIL initially because the workflow files don't exist yet.
 *
 * Tests verify:
 * - .github/workflows/ci.yml exists
 * - Workflow runs on push and PR
 * - Workflow has jobs for: lint, typecheck, test, build
 * - Matrix strategy tests multiple Node versions (18, 20, 22)
 * - Coverage is uploaded to Codecov
 * - Release workflow exists for npm publishing
 * - Workflow uses pnpm for package management
 */

import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { parse as parseYaml } from 'yaml';

// Resolve to repo root - works from both /test and /packages/*/test
const ROOT_DIR = import.meta.dirname.includes('packages')
  ? join(import.meta.dirname, '..', '..', '..')
  : join(import.meta.dirname, '..');
const CI_WORKFLOW_PATH = join(ROOT_DIR, '.github', 'workflows', 'ci.yml');
const RELEASE_WORKFLOW_PATH = join(ROOT_DIR, '.github', 'workflows', 'release.yml');

describe('GitHub Actions CI/CD Pipeline', () => {
  describe('CI Workflow File Existence', () => {
    it('should have .github/workflows/ci.yml file', () => {
      expect(
        existsSync(CI_WORKFLOW_PATH),
        `Expected CI workflow at ${CI_WORKFLOW_PATH}`
      ).toBe(true);
    });
  });

  describe('CI Workflow Configuration', () => {
    let workflow: any;

    const loadCIWorkflow = () => {
      if (!existsSync(CI_WORKFLOW_PATH)) {
        throw new Error(`CI workflow file not found: ${CI_WORKFLOW_PATH}`);
      }
      const content = readFileSync(CI_WORKFLOW_PATH, 'utf-8');
      return parseYaml(content);
    };

    it('should trigger on push events', () => {
      workflow = loadCIWorkflow();
      expect(workflow.on).toBeDefined();
      expect(workflow.on.push || workflow.on.includes?.('push')).toBeTruthy();
    });

    it('should trigger on pull_request events', () => {
      workflow = loadCIWorkflow();
      expect(workflow.on).toBeDefined();
      expect(
        workflow.on.pull_request || workflow.on.includes?.('pull_request')
      ).toBeTruthy();
    });

    it('should have a lint job', () => {
      workflow = loadCIWorkflow();
      expect(workflow.jobs).toBeDefined();
      expect(workflow.jobs.lint).toBeDefined();
    });

    it('should have a typecheck job', () => {
      workflow = loadCIWorkflow();
      expect(workflow.jobs).toBeDefined();
      expect(workflow.jobs.typecheck).toBeDefined();
    });

    it('should have a test job', () => {
      workflow = loadCIWorkflow();
      expect(workflow.jobs).toBeDefined();
      expect(workflow.jobs.test).toBeDefined();
    });

    it('should have a build job', () => {
      workflow = loadCIWorkflow();
      expect(workflow.jobs).toBeDefined();
      expect(workflow.jobs.build).toBeDefined();
    });

    describe('Node Version Matrix', () => {
      it('should use matrix strategy with multiple Node versions', () => {
        workflow = loadCIWorkflow();
        const testJob = workflow.jobs?.test;
        expect(testJob?.strategy?.matrix).toBeDefined();
        expect(testJob?.strategy?.matrix?.['node-version']).toBeDefined();
        expect(Array.isArray(testJob?.strategy?.matrix?.['node-version'])).toBe(true);
      });

      it('should test Node 18', () => {
        workflow = loadCIWorkflow();
        const nodeVersions = workflow.jobs?.test?.strategy?.matrix?.['node-version'] || [];
        expect(
          nodeVersions.some((v: any) => v === 18 || v === '18' || v === '18.x')
        ).toBe(true);
      });

      it('should test Node 20', () => {
        workflow = loadCIWorkflow();
        const nodeVersions = workflow.jobs?.test?.strategy?.matrix?.['node-version'] || [];
        expect(
          nodeVersions.some((v: any) => v === 20 || v === '20' || v === '20.x')
        ).toBe(true);
      });

      it('should test Node 22', () => {
        workflow = loadCIWorkflow();
        const nodeVersions = workflow.jobs?.test?.strategy?.matrix?.['node-version'] || [];
        expect(
          nodeVersions.some((v: any) => v === 22 || v === '22' || v === '22.x')
        ).toBe(true);
      });
    });

    describe('Package Manager (pnpm)', () => {
      it('should use pnpm for package management', () => {
        workflow = loadCIWorkflow();
        const allSteps = Object.values(workflow.jobs || {}).flatMap(
          (job: any) => job.steps || []
        );

        // Check for pnpm setup or usage
        const usesPnpm = allSteps.some(
          (step: any) =>
            step.uses?.includes('pnpm') ||
            step.run?.includes('pnpm') ||
            step.name?.toLowerCase().includes('pnpm')
        );

        expect(usesPnpm).toBe(true);
      });

      it('should not use npm for installation (should use pnpm)', () => {
        workflow = loadCIWorkflow();
        const allSteps = Object.values(workflow.jobs || {}).flatMap(
          (job: any) => job.steps || []
        );

        // Check that we're not using npm install
        const usesNpmInstall = allSteps.some(
          (step: any) =>
            step.run?.includes('npm install') ||
            step.run?.includes('npm ci')
        );

        expect(usesNpmInstall).toBe(false);
      });
    });

    describe('Codecov Integration', () => {
      it('should upload coverage to Codecov', () => {
        workflow = loadCIWorkflow();
        const testJob = workflow.jobs?.test;
        expect(testJob?.steps).toBeDefined();

        const codecovStep = testJob?.steps?.find(
          (step: any) =>
            step.uses?.includes('codecov') ||
            step.name?.toLowerCase().includes('codecov') ||
            step.run?.includes('codecov')
        );

        expect(codecovStep).toBeDefined();
      });

      it('should run coverage before uploading to Codecov', () => {
        workflow = loadCIWorkflow();
        const testJob = workflow.jobs?.test;
        expect(testJob?.steps).toBeDefined();

        const coverageStep = testJob?.steps?.find(
          (step: any) =>
            step.run?.includes('coverage') ||
            step.name?.toLowerCase().includes('coverage')
        );

        expect(coverageStep).toBeDefined();
      });
    });

    describe('Job Dependencies', () => {
      it('should have jobs that fail if tests fail', () => {
        workflow = loadCIWorkflow();
        const testJob = workflow.jobs?.test;

        // Verify no continue-on-error for test job
        expect(testJob?.['continue-on-error']).not.toBe(true);

        // Verify no continue-on-error for test steps
        const testSteps = testJob?.steps?.filter(
          (step: any) =>
            step.run?.includes('test') ||
            step.run?.includes('vitest') ||
            step.name?.toLowerCase().includes('test')
        );

        testSteps?.forEach((step: any) => {
          expect(step?.['continue-on-error']).not.toBe(true);
        });
      });
    });
  });

  describe('Release Workflow', () => {
    it('should have .github/workflows/release.yml file', () => {
      expect(
        existsSync(RELEASE_WORKFLOW_PATH),
        `Expected release workflow at ${RELEASE_WORKFLOW_PATH}`
      ).toBe(true);
    });

    describe('Release Workflow Configuration', () => {
      let releaseWorkflow: any;

      const loadReleaseWorkflow = () => {
        if (!existsSync(RELEASE_WORKFLOW_PATH)) {
          throw new Error(`Release workflow file not found: ${RELEASE_WORKFLOW_PATH}`);
        }
        const content = readFileSync(RELEASE_WORKFLOW_PATH, 'utf-8');
        return parseYaml(content);
      };

      it('should have npm publish job', () => {
        releaseWorkflow = loadReleaseWorkflow();
        expect(releaseWorkflow.jobs).toBeDefined();

        const hasPublishJob = Object.values(releaseWorkflow.jobs || {}).some(
          (job: any) =>
            job.steps?.some(
              (step: any) =>
                step.run?.includes('npm publish') ||
                step.run?.includes('pnpm publish') ||
                step.name?.toLowerCase().includes('publish')
            )
        );

        expect(hasPublishJob).toBe(true);
      });

      it('should trigger on version tags or releases', () => {
        releaseWorkflow = loadReleaseWorkflow();
        expect(releaseWorkflow.on).toBeDefined();

        const hasReleaseTrigger =
          releaseWorkflow.on.push?.tags ||
          releaseWorkflow.on.release ||
          releaseWorkflow.on.workflow_dispatch;

        expect(hasReleaseTrigger).toBeTruthy();
      });

      it('should use pnpm for publishing', () => {
        releaseWorkflow = loadReleaseWorkflow();
        const allSteps = Object.values(releaseWorkflow.jobs || {}).flatMap(
          (job: any) => job.steps || []
        );

        const usesPnpm = allSteps.some(
          (step: any) =>
            step.uses?.includes('pnpm') ||
            step.run?.includes('pnpm')
        );

        expect(usesPnpm).toBe(true);
      });

      it('should require NPM_TOKEN secret for publishing', () => {
        releaseWorkflow = loadReleaseWorkflow();
        const allSteps = Object.values(releaseWorkflow.jobs || {}).flatMap(
          (job: any) => job.steps || []
        );

        const hasNpmToken = allSteps.some(
          (step: any) =>
            step.env?.NODE_AUTH_TOKEN?.includes('NPM_TOKEN') ||
            step.env?.NPM_TOKEN ||
            step.with?.['registry-url']?.includes('npm')
        );

        expect(hasNpmToken).toBe(true);
      });
    });
  });
});
