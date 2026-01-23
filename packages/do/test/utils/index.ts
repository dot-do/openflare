/**
 * Test utilities for @openflare/do
 *
 * Exports shared mock factories and test helpers.
 */

export {
  // IcebergAdapter mocks
  createMockIcebergAdapter,
  type MockIcebergAdapterOptions,

  // Lock service mocks
  createMockLockService,
  type MockLockServiceOptions,

  // R2 bucket mocks
  createMockR2Bucket,
  type MockR2Bucket,

  // WAL storage mocks
  createMockWALStorage,
  type MockWALStorage,
  type WALEntry,

  // SQLite connection mocks
  createMockSql,
  type SqliteConnection,

  // State helpers
  createTestState,
  type CreateTestStateOptions,
} from './mocks.js';
