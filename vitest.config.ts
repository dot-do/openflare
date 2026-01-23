import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  test: {
    name: 'root',
    include: ['test/**/*.test.ts'],
    environment: 'node',
    testTimeout: 10000,
    globals: true,
    // Memory optimization: use forks pool and limit concurrency
    pool: 'forks',
    poolOptions: {
      forks: {
        singleFork: true,
      },
    },
    maxConcurrency: 1,
    fileParallelism: false,
    // Coverage configuration
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      reportsDirectory: './coverage',
      include: ['packages/*/src/**/*.ts'],
      exclude: [
        'packages/*/src/**/*.d.ts',
        'packages/*/src/**/*.test.ts',
        '**/node_modules/**',
      ],
      thresholds: {
        statements: 50,
        branches: 50,
        functions: 50,
        lines: 50,
      },
    },
    // Workspace configuration for all packages
    // This defines the workspace projects ('packages/*')
    projects: [
      // Root project tests
      {
        test: {
          name: 'root',
          include: ['test/**/*.test.ts'],
          environment: 'node',
          testTimeout: 10000,
          globals: true,
          // Memory optimization: use forks pool and limit concurrency
          pool: 'forks',
          poolOptions: {
            forks: {
              singleFork: true,
            },
          },
          maxConcurrency: 1,
          fileParallelism: false,
        },
        resolve: {
          alias: {
            '@openflare/do': resolve(__dirname, './packages/do/src/index.ts'),
            '@openflare/runtime': resolve(__dirname, './packages/runtime/src/index.ts'),
            '@openflare/api': resolve(__dirname, './packages/api/src/index.ts'),
            '@openflare/errors': resolve(__dirname, './packages/errors/src/index.ts'),
          },
        },
      },
      // All packages with vitest configs
      'packages/*/vitest.config.ts',
    ],
  },
  resolve: {
    alias: {
      '@openflare/do': resolve(__dirname, './packages/do/src/index.ts'),
      '@openflare/runtime': resolve(__dirname, './packages/runtime/src/index.ts'),
      '@openflare/api': resolve(__dirname, './packages/api/src/index.ts'),
      '@openflare/errors': resolve(__dirname, './packages/errors/src/index.ts'),
    },
  },
});
