/**
 * NPM Publish Workflow Tests (RED Phase)
 *
 * These tests verify that proper npm publishing infrastructure exists.
 * They should FAIL initially because the publishing setup doesn't exist yet.
 *
 * Requirements:
 * 1. All packages have valid package.json with name, version, main, types
 * 2. All packages have prepublishOnly script
 * 3. Release workflow exists (.github/workflows/release.yml)
 * 4. Workflow triggers on version tags (v*)
 * 5. Workflow publishes to npm with provenance
 * 6. CHANGELOG.md exists for each package
 * 7. Packages are scoped under @openflare
 */

import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { parse as parseYaml } from 'yaml';

// Resolve to repo root
const ROOT_DIR = import.meta.dirname.includes('packages')
  ? join(import.meta.dirname, '..', '..', '..')
  : join(import.meta.dirname, '..');

const PACKAGES_DIR = join(ROOT_DIR, 'packages');
const RELEASE_WORKFLOW_PATH = join(ROOT_DIR, '.github', 'workflows', 'release.yml');

// Expected packages that should be published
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

describe('NPM Publish Infrastructure', () => {
  describe('Package Configuration', () => {
    for (const packageName of EXPECTED_PACKAGES) {
      describe(`@openflare/${packageName}`, () => {
        const packageJsonPath = join(PACKAGES_DIR, packageName, 'package.json');
        let packageJson: any;

        it('should have a package.json file', () => {
          expect(existsSync(packageJsonPath)).toBe(true);
          if (existsSync(packageJsonPath)) {
            const content = readFileSync(packageJsonPath, 'utf-8');
            packageJson = JSON.parse(content);
          }
        });

        it('should be scoped under @openflare', () => {
          if (!packageJson && existsSync(packageJsonPath)) {
            const content = readFileSync(packageJsonPath, 'utf-8');
            packageJson = JSON.parse(content);
          }
          expect(packageJson.name).toBe(`@openflare/${packageName}`);
        });

        it('should have a valid version following semver', () => {
          if (!packageJson && existsSync(packageJsonPath)) {
            const content = readFileSync(packageJsonPath, 'utf-8');
            packageJson = JSON.parse(content);
          }
          expect(packageJson.version).toBeDefined();
          // Semver regex: X.Y.Z or X.Y.Z-prerelease
          const semverRegex = /^\d+\.\d+\.\d+(-[a-zA-Z0-9.]+)?$/;
          expect(packageJson.version).toMatch(semverRegex);
        });

        it('should have main field pointing to dist/index.js', () => {
          if (!packageJson && existsSync(packageJsonPath)) {
            const content = readFileSync(packageJsonPath, 'utf-8');
            packageJson = JSON.parse(content);
          }
          expect(packageJson.main).toBeDefined();
          expect(packageJson.main).toMatch(/dist\/index\.js$/);
        });

        it('should have types field pointing to dist/index.d.ts', () => {
          if (!packageJson && existsSync(packageJsonPath)) {
            const content = readFileSync(packageJsonPath, 'utf-8');
            packageJson = JSON.parse(content);
          }
          expect(packageJson.types).toBeDefined();
          expect(packageJson.types).toMatch(/dist\/index\.d\.ts$/);
        });

        it('should have exports field with types and import', () => {
          if (!packageJson && existsSync(packageJsonPath)) {
            const content = readFileSync(packageJsonPath, 'utf-8');
            packageJson = JSON.parse(content);
          }
          expect(packageJson.exports).toBeDefined();
          expect(packageJson.exports['.']).toBeDefined();
          expect(packageJson.exports['.'].types).toBeDefined();
          expect(packageJson.exports['.'].import).toBeDefined();
        });

        it('should have type: "module"', () => {
          if (!packageJson && existsSync(packageJsonPath)) {
            const content = readFileSync(packageJsonPath, 'utf-8');
            packageJson = JSON.parse(content);
          }
          expect(packageJson.type).toBe('module');
        });

        it('should have prepublishOnly script', () => {
          if (!packageJson && existsSync(packageJsonPath)) {
            const content = readFileSync(packageJsonPath, 'utf-8');
            packageJson = JSON.parse(content);
          }
          expect(packageJson.scripts).toBeDefined();
          expect(packageJson.scripts.prepublishOnly).toBeDefined();
          expect(packageJson.scripts.prepublishOnly).toContain('build');
        });

        it('should have build script', () => {
          if (!packageJson && existsSync(packageJsonPath)) {
            const content = readFileSync(packageJsonPath, 'utf-8');
            packageJson = JSON.parse(content);
          }
          expect(packageJson.scripts).toBeDefined();
          expect(packageJson.scripts.build).toBeDefined();
        });

        it('should have files field including dist and README', () => {
          if (!packageJson && existsSync(packageJsonPath)) {
            const content = readFileSync(packageJsonPath, 'utf-8');
            packageJson = JSON.parse(content);
          }
          expect(packageJson.files).toBeDefined();
          expect(Array.isArray(packageJson.files)).toBe(true);
          expect(packageJson.files).toContain('dist');
          expect(packageJson.files).toContain('README.md');
        });

        it('should have MIT license', () => {
          if (!packageJson && existsSync(packageJsonPath)) {
            const content = readFileSync(packageJsonPath, 'utf-8');
            packageJson = JSON.parse(content);
          }
          expect(packageJson.license).toBe('MIT');
        });

        it('should have repository field', () => {
          if (!packageJson && existsSync(packageJsonPath)) {
            const content = readFileSync(packageJsonPath, 'utf-8');
            packageJson = JSON.parse(content);
          }
          expect(packageJson.repository).toBeDefined();
          expect(packageJson.repository.type).toBe('git');
          expect(packageJson.repository.url).toContain('github.com');
          expect(packageJson.repository.directory).toBe(`packages/${packageName}`);
        });

        it('should have keywords including cloudflare, workers, openflare', () => {
          if (!packageJson && existsSync(packageJsonPath)) {
            const content = readFileSync(packageJsonPath, 'utf-8');
            packageJson = JSON.parse(content);
          }
          expect(packageJson.keywords).toBeDefined();
          expect(Array.isArray(packageJson.keywords)).toBe(true);
          expect(packageJson.keywords).toContain('cloudflare');
          expect(packageJson.keywords).toContain('workers');
          expect(packageJson.keywords).toContain('openflare');
        });

        it('should not be marked as private', () => {
          if (!packageJson && existsSync(packageJsonPath)) {
            const content = readFileSync(packageJsonPath, 'utf-8');
            packageJson = JSON.parse(content);
          }
          // Private should either be false or undefined
          expect(packageJson.private).not.toBe(true);
        });

        it('should have a CHANGELOG.md file', () => {
          const changelogPath = join(PACKAGES_DIR, packageName, 'CHANGELOG.md');
          expect(existsSync(changelogPath)).toBe(true);
        });

        it('should have a README.md file', () => {
          const readmePath = join(PACKAGES_DIR, packageName, 'README.md');
          expect(existsSync(readmePath)).toBe(true);
        });
      });
    }
  });

  describe('Release Workflow', () => {
    it('should have .github/workflows/release.yml file', () => {
      expect(existsSync(RELEASE_WORKFLOW_PATH)).toBe(true);
    });

    describe('Workflow Configuration', () => {
      let workflow: any;

      const loadWorkflow = () => {
        if (!existsSync(RELEASE_WORKFLOW_PATH)) {
          throw new Error(`Release workflow file not found: ${RELEASE_WORKFLOW_PATH}`);
        }
        const content = readFileSync(RELEASE_WORKFLOW_PATH, 'utf-8');
        return parseYaml(content);
      };

      it('should trigger on version tags (v*)', () => {
        workflow = loadWorkflow();
        expect(workflow.on).toBeDefined();
        expect(workflow.on.push).toBeDefined();
        expect(workflow.on.push.tags).toBeDefined();
        expect(Array.isArray(workflow.on.push.tags)).toBe(true);
        expect(workflow.on.push.tags).toContain('v*');
      });

      it('should have a publish job', () => {
        workflow = loadWorkflow();
        expect(workflow.jobs).toBeDefined();
        expect(workflow.jobs.publish).toBeDefined();
      });

      it('should use Node.js setup action', () => {
        workflow = loadWorkflow();
        const publishJob = workflow.jobs?.publish;
        expect(publishJob?.steps).toBeDefined();
        expect(Array.isArray(publishJob?.steps)).toBe(true);

        const nodeSetupStep = publishJob?.steps?.find(
          (step: any) => step.uses?.startsWith('actions/setup-node@')
        );
        expect(nodeSetupStep).toBeDefined();
      });

      it('should configure npm registry in Node.js setup', () => {
        workflow = loadWorkflow();
        const publishJob = workflow.jobs?.publish;
        const nodeSetupStep = publishJob?.steps?.find(
          (step: any) => step.uses?.startsWith('actions/setup-node@')
        );
        expect(nodeSetupStep?.with).toBeDefined();
        expect(nodeSetupStep?.with['registry-url']).toBe('https://registry.npmjs.org');
      });

      it('should install dependencies', () => {
        workflow = loadWorkflow();
        const publishJob = workflow.jobs?.publish;
        const installStep = publishJob?.steps?.find(
          (step: any) =>
            step.run?.includes('npm install') ||
            step.run?.includes('npm ci') ||
            step.name?.toLowerCase().includes('install')
        );
        expect(installStep).toBeDefined();
      });

      it('should build packages before publishing', () => {
        workflow = loadWorkflow();
        const publishJob = workflow.jobs?.publish;
        const buildStep = publishJob?.steps?.find(
          (step: any) =>
            step.run?.includes('npm run build') ||
            step.run?.includes('build') ||
            step.name?.toLowerCase().includes('build')
        );
        expect(buildStep).toBeDefined();
      });

      it('should run tests before publishing', () => {
        workflow = loadWorkflow();
        const publishJob = workflow.jobs?.publish;
        const testStep = publishJob?.steps?.find(
          (step: any) =>
            step.run?.includes('npm test') ||
            step.run?.includes('vitest') ||
            step.name?.toLowerCase().includes('test')
        );
        expect(testStep).toBeDefined();
      });

      it('should publish to npm with provenance', () => {
        workflow = loadWorkflow();
        const publishJob = workflow.jobs?.publish;
        const publishStep = publishJob?.steps?.find(
          (step: any) =>
            step.run?.includes('npm publish') ||
            step.name?.toLowerCase().includes('publish')
        );
        expect(publishStep).toBeDefined();
        expect(publishStep?.run).toContain('--provenance');
      });

      it('should publish with public access', () => {
        workflow = loadWorkflow();
        const publishJob = workflow.jobs?.publish;
        const publishStep = publishJob?.steps?.find(
          (step: any) =>
            step.run?.includes('npm publish') ||
            step.name?.toLowerCase().includes('publish')
        );
        expect(publishStep).toBeDefined();
        expect(publishStep?.run).toContain('--access public');
      });

      it('should use NODE_AUTH_TOKEN secret for npm authentication', () => {
        workflow = loadWorkflow();
        const publishJob = workflow.jobs?.publish;
        const publishStep = publishJob?.steps?.find(
          (step: any) =>
            step.run?.includes('npm publish') ||
            step.name?.toLowerCase().includes('publish')
        );
        expect(publishStep).toBeDefined();
        expect(publishStep?.env).toBeDefined();
        expect(publishStep?.env.NODE_AUTH_TOKEN).toBe('${{ secrets.NPM_TOKEN }}');
      });

      it('should have permissions for id-token (required for provenance)', () => {
        workflow = loadWorkflow();
        const publishJob = workflow.jobs?.publish;
        expect(publishJob?.permissions).toBeDefined();
        expect(publishJob?.permissions['id-token']).toBe('write');
      });

      it('should have permissions for contents (required for checkout)', () => {
        workflow = loadWorkflow();
        const publishJob = workflow.jobs?.publish;
        expect(publishJob?.permissions).toBeDefined();
        expect(publishJob?.permissions.contents).toBe('read');
      });

      it('should publish all packages in workspaces', () => {
        workflow = loadWorkflow();
        const publishJob = workflow.jobs?.publish;
        const publishStep = publishJob?.steps?.find(
          (step: any) =>
            step.run?.includes('npm publish') ||
            step.name?.toLowerCase().includes('publish')
        );
        expect(publishStep).toBeDefined();
        expect(publishStep?.run).toContain('--workspaces');
      });

      it('should checkout code with actions/checkout', () => {
        workflow = loadWorkflow();
        const publishJob = workflow.jobs?.publish;
        const checkoutStep = publishJob?.steps?.find(
          (step: any) => step.uses?.startsWith('actions/checkout@')
        );
        expect(checkoutStep).toBeDefined();
      });

      it('should run on ubuntu-latest', () => {
        workflow = loadWorkflow();
        const publishJob = workflow.jobs?.publish;
        expect(publishJob['runs-on']).toBe('ubuntu-latest');
      });
    });
  });

  describe('Package Publishing Readiness', () => {
    it('should have all packages with consistent versions', () => {
      const versions = new Set<string>();
      for (const packageName of EXPECTED_PACKAGES) {
        const packageJsonPath = join(PACKAGES_DIR, packageName, 'package.json');
        if (existsSync(packageJsonPath)) {
          const content = readFileSync(packageJsonPath, 'utf-8');
          const packageJson = JSON.parse(content);
          versions.add(packageJson.version);
        }
      }
      // All packages should have the same version for coordinated releases
      expect(versions.size).toBe(1);
    });

    it('should have all packages using workspace protocol for internal dependencies', () => {
      for (const packageName of EXPECTED_PACKAGES) {
        const packageJsonPath = join(PACKAGES_DIR, packageName, 'package.json');
        if (existsSync(packageJsonPath)) {
          const content = readFileSync(packageJsonPath, 'utf-8');
          const packageJson = JSON.parse(content);

          const allDeps = {
            ...packageJson.dependencies,
            ...packageJson.devDependencies,
          };

          // Check if any @openflare dependencies exist
          const openFlareDeps = Object.entries(allDeps).filter(([name]) =>
            name.startsWith('@openflare/')
          );

          // If there are @openflare dependencies, they should use workspace protocol
          for (const [depName, depVersion] of openFlareDeps) {
            expect(depVersion).toMatch(/^(workspace:\*|workspace:\^|workspace:~)/);
          }
        }
      }
    });

    it('should have root package.json configured for workspaces', () => {
      const rootPackageJsonPath = join(ROOT_DIR, 'package.json');
      expect(existsSync(rootPackageJsonPath)).toBe(true);

      const content = readFileSync(rootPackageJsonPath, 'utf-8');
      const rootPackageJson = JSON.parse(content);

      // Root should define workspaces
      expect(rootPackageJson.workspaces).toBeDefined();
      expect(Array.isArray(rootPackageJson.workspaces)).toBe(true);
      expect(rootPackageJson.workspaces).toContain('packages/*');
    });

    it('should have root package.json marked as private', () => {
      const rootPackageJsonPath = join(ROOT_DIR, 'package.json');
      const content = readFileSync(rootPackageJsonPath, 'utf-8');
      const rootPackageJson = JSON.parse(content);

      // Root workspace should be private
      expect(rootPackageJson.private).toBe(true);
    });
  });

  describe('Version Tagging', () => {
    it('should have a consistent versioning strategy documented', () => {
      const readmePath = join(ROOT_DIR, 'README.md');
      expect(existsSync(readmePath)).toBe(true);

      const content = readFileSync(readmePath, 'utf-8');
      // Should mention versioning, releases, or tags
      const hasVersioningInfo =
        content.toLowerCase().includes('version') ||
        content.toLowerCase().includes('release') ||
        content.toLowerCase().includes('publish');

      expect(hasVersioningInfo).toBe(true);
    });
  });
});
