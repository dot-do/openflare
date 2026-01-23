import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    name: 'deploy',
    root: '..',
    include: ['**/test/**/*.test.ts'],
    testTimeout: 30000,
    hookTimeout: 30000,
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
      include: ['**/*.ts'],
      exclude: ['**/*.d.ts', '**/*.test.ts', '**/node_modules/**'],
      thresholds: {
        statements: 50,
        branches: 50,
        functions: 50,
        lines: 50,
      },
    },
  },
})
