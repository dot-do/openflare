/**
 * Vitest Workspace Configuration
 *
 * This file defines the workspace for running tests across all packages
 * in the monorepo. It enables running `pnpm test` from the root to
 * execute tests in all packages with aggregated coverage reporting.
 *
 * @see https://vitest.dev/guide/workspace
 */
import { defineWorkspace } from 'vitest/config';

export default defineWorkspace([
  // Root-level tests
  'vitest.config.ts',
  // All package-level test configurations
  'packages/*',
]);
