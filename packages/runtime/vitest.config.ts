import { defineConfig } from 'vitest/config';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@openflare/do': resolve(__dirname, '../do/src/index.ts'),
      '@openflare/api': resolve(__dirname, '../api/src/index.ts'),
      '@openflare/errors': resolve(__dirname, '../errors/src/index.ts'),
    },
  },
  test: {
    name: 'runtime',
    include: ['test/**/*.test.ts'],
    environment: 'node',
    testTimeout: 10000,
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
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.d.ts', 'src/**/*.test.ts'],
      thresholds: {
        statements: 50,
        branches: 50,
        functions: 50,
        lines: 50,
      },
    },
  },
});
