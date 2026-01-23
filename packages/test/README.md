# @openflare/test

WPT conformance test infrastructure for OpenFlare. Run Web Platform Tests against multiple targets to verify compatibility.

## Installation

```bash
npm install @openflare/test
```

## Basic Usage

```typescript
import { WPTHarness, ExpectationManager, MultiTargetRunner } from '@openflare/test';

// Parse WPT test files
const harness = new WPTHarness();
const tests = await harness.parseTestFile('fetch/basic.any.html');

// Run tests against multiple targets
const runner = new MultiTargetRunner(['openflare', 'miniflare', 'cloudflare']);
const results = await runner.runTests(tests);

// Manage test expectations
const expectations = new ExpectationManager('./expectations.json');
expectations.update(results);
```

## API Overview

### Harness

- `WPTHarness` - Parse and execute Web Platform Tests

### Expectations

- `ExpectationManager` - Manage test expectations and baselines

### Runners

- `MultiTargetRunner` - Run tests against multiple targets
- `OpenFlareRunner` - Run tests against OpenFlare
- `MiniflareRunner` - Run tests against Miniflare
- `CloudflareRunner` - Run tests against Cloudflare Workers

## Test Targets

| Target | Description |
|--------|-------------|
| `openflare` | OpenFlare runtime |
| `miniflare` | Miniflare local development |
| `cloudflare` | Cloudflare Workers production |

## WPT Harness

Parse and run Web Platform Test files:

```typescript
import { WPTHarness } from '@openflare/test';

const harness = new WPTHarness();

// Parse a test file
const tests = await harness.parseTestFile('streams/readable-streams.any.js');

// Run tests
for (const test of tests) {
  const result = await harness.runTest(test);
  console.log(`${test.name}: ${result.status}`);
}
```

## Multi-Target Testing

Compare behavior across different runtimes:

```typescript
import { MultiTargetRunner } from '@openflare/test';

const runner = new MultiTargetRunner(['openflare', 'miniflare', 'cloudflare']);

const results = await runner.runTests(tests);

// Compare results
for (const test of tests) {
  const openflare = results.get('openflare').get(test.name);
  const cloudflare = results.get('cloudflare').get(test.name);

  if (openflare.status !== cloudflare.status) {
    console.log(`Mismatch: ${test.name}`);
    console.log(`  OpenFlare: ${openflare.status}`);
    console.log(`  Cloudflare: ${cloudflare.status}`);
  }
}
```

## Expectation Management

Track expected test results and detect regressions:

```typescript
import { ExpectationManager } from '@openflare/test';

const expectations = new ExpectationManager('./expectations.json');

// Load existing expectations
await expectations.load();

// Check results against expectations
const report = expectations.check(results);

console.log(`Passed: ${report.passed}`);
console.log(`Failed: ${report.failed}`);
console.log(`New passes: ${report.newPasses}`);
console.log(`Regressions: ${report.regressions}`);

// Update expectations
expectations.update(results);
await expectations.save();
```

## Test File Format

WPT test files follow the Web Platform Tests format:

```javascript
// readable-streams.any.js
test(() => {
  const rs = new ReadableStream();
  assert_true(rs instanceof ReadableStream);
}, 'ReadableStream constructor');

promise_test(async () => {
  const rs = new ReadableStream({
    start(controller) {
      controller.enqueue('chunk');
      controller.close();
    }
  });
  const reader = rs.getReader();
  const { value, done } = await reader.read();
  assert_equals(value, 'chunk');
}, 'ReadableStream read');
```

## Configuration

```typescript
interface TestConfig {
  targets: string[];          // Targets to test against
  timeout: number;            // Test timeout in ms
  parallel: boolean;          // Run tests in parallel
  expectationsPath: string;   // Path to expectations file
  reportPath: string;         // Path for test reports
}
```

## E2E Testing Infrastructure

The package also provides comprehensive E2E test utilities for end-to-end testing of OpenFlare components.

### Setup/Teardown Lifecycle

```typescript
import { createE2ESetup, withSetup } from '@openflare/test/e2e';

// Create setup manager
const setup = createE2ESetup({
  target: 'openflare',
  timeout: 30000,
  verbose: true,
});

// Register lifecycle hooks
setup.beforeAll(async () => {
  await initializeDatabase();
});

setup.beforeEach(async () => {
  await seedTestData();
});

setup.afterEach(async (error) => {
  await clearTestData();
  if (error) console.log('Test failed:', error.message);
});

setup.afterAll(async () => {
  await closeDatabase();
});

// Track resources that need cleanup
setup.registerResource({
  id: 'test-server',
  type: 'process',
  cleanup: async () => {
    await server.close();
  },
});

// Run setup
await setup.runGlobalSetup();

// Wrap tests with automatic setup/teardown
const wrappedTest = withSetup(setup, async () => {
  // Test code here
  return result;
});
```

### Test Isolation

```typescript
import { createIsolation, withIsolation } from '@openflare/test/e2e';

// Create isolation context
const isolation = createIsolation({ prefix: 'my-test-' });

// Create isolated temporary directory
const workDir = isolation.createWorkDir('db');

// Generate unique identifiers
const userId = isolation.uniqueId('user'); // 'user-abc123def456'
const testName = isolation.uniqueTestName('my test'); // 'my test [abc123]'
const port = isolation.uniquePort(); // Unique ephemeral port

// Copy files into isolated context
const configPath = isolation.copyInto('./config.json', workDir);

// Create state snapshots
const snapshot = isolation.createSnapshot({ count: 1 });
// ... modify state ...
const restored = isolation.restoreSnapshot(snapshot.id);

// Cleanup on dispose
isolation.dispose();

// Or use the helper function
await withIsolation(async (ctx) => {
  const workDir = ctx.createWorkDir();
  // ... tests with automatic cleanup ...
});
```

### Environment Configuration

```typescript
import {
  createOpenflareEnv,
  createMiniflareEnv,
  withEnv,
  requireEnv,
  getEnvBool,
} from '@openflare/test/e2e';

// Create target-specific environment
const env = createOpenflareEnv({
  features: {
    websockets: true,
    hibernation: false,
  },
});

// Check feature flags
if (env.hasFeature('websockets')) {
  // Run websocket tests
}

// Apply environment to process.env
env.apply();
// ... run tests ...
env.restore();

// Run with temporary environment
const result = await withEnv({ DEBUG: 'true' }, async () => {
  return await someOperation();
});

// Get required environment variables
const apiKey = requireEnv('API_KEY', 'API_KEY is required');

// Get typed environment values
const debugMode = getEnvBool('DEBUG', false);
const timeout = getEnvNumber('TIMEOUT', 30000);
```

### Test Fixtures

```typescript
import {
  createTestFile,
  createPassingTestFile,
  createFailingTestFile,
  createMixedTestFile,
  createMockStorage,
  createMockIcebergAdapter,
  fixtures,
} from '@openflare/test/e2e';

// Create WPT test file fixtures
const testFile = createTestFile({
  path: 'fetch/basic.any.html',
  title: 'Basic Fetch Tests',
  scripts: ['test(() => assert_true(true), "simple test");'],
});

const passing = createPassingTestFile('test.any.html', 5);
const failing = createFailingTestFile('test.any.html', 3);
const mixed = createMixedTestFile('test.any.html', 3, 2);

// Create mock implementations
const storage = createMockStorage();
await storage.put('key', 'value');
const value = await storage.get('key');

const iceberg = createMockIcebergAdapter();
const snapshot = await iceberg.createSnapshot(data);

// Use standard fixtures
const users = fixtures.users;
const sqlSchema = fixtures.sqlTables.users;
const kvData = fixtures.simpleKV;
```

### Retry and Timeout Helpers

```typescript
import { retry, timeout } from '@openflare/test/e2e';

// Retry flaky operations
const result = await retry(
  async () => {
    return await flakeyNetworkCall();
  },
  3, // maxAttempts
  100 // delayMs
);

// Race with timeout
await Promise.race([
  someAsyncOperation(),
  timeout(5000, 'Operation'),
]);
```

## CI Integration

```yaml
# .github/workflows/wpt.yml
- name: Run WPT Tests
  run: |
    npx @openflare/test run \
      --targets openflare,cloudflare \
      --expectations ./expectations.json \
      --report ./test-report.json
```

## Memory Management

Vitest/Vite consume significant memory. Follow these guidelines:

1. Never run multiple vitest instances in parallel
2. Use `npx vitest run` (not watch mode) for CI
3. Run ONE test file at a time when dispatching subagents
4. Kill orphaned processes: `pkill -9 -f vitest; pkill -9 -f vite`

## Documentation

For full documentation, visit [openflare.dev/docs/test](https://openflare.dev/docs/test).

## License

MIT
