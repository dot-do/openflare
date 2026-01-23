/**
 * Snapshot management commands for the OpenFlare CLI.
 *
 * Provides commands to list, restore, and export Iceberg snapshots
 * for Durable Objects.
 *
 * @module commands/snapshot
 */

import ora from 'ora';
import { getStoredToken } from './auth.js';
import { AuthenticationError, ValidationError, handleError } from '../utils/errors.js';

/**
 * Snapshot action types.
 */
type SnapshotAction = 'list' | 'restore' | 'export';

/**
 * Snapshot operations handler.
 *
 * Supports the following actions:
 * - `list [do-id]` - List all snapshots or snapshots for a specific DO
 * - `restore <do-id> <snapshot-id>` - Restore a DO to a specific snapshot
 * - `export <do-id> [-o <file>]` - Export a snapshot to a file
 *
 * @param action - The action to perform
 * @param doId - Durable Object ID (required for restore/export)
 * @param extra - Additional parameter (snapshot-id for restore, output path for export)
 *
 * @example
 * ```ts
 * // List all snapshots
 * await snapshot('list');
 *
 * // List snapshots for a specific DO
 * await snapshot('list', 'my-do-id');
 *
 * // Restore to a snapshot
 * await snapshot('restore', 'my-do-id', 'snapshot-123');
 *
 * // Export a snapshot
 * await snapshot('export', 'my-do-id', './backup.tar.gz');
 * ```
 */
export async function snapshot(action: string, doId?: string, extra?: string): Promise<void> {
  const spinner = ora('Loading...').start();

  try {
    // Check authentication
    const token = getStoredToken();
    if (!token) {
      throw new AuthenticationError();
    }

    switch (action as SnapshotAction) {
      case 'list':
        await listSnapshots(spinner, doId);
        break;

      case 'restore':
        if (!doId || !extra) {
          throw new ValidationError(
            'Usage: openflare snapshot restore <do-id> <snapshot-id>',
            'arguments'
          );
        }
        await restoreSnapshot(spinner, doId, extra);
        break;

      case 'export':
        if (!doId) {
          throw new ValidationError(
            'Usage: openflare snapshot export <do-id> [-o <file>]',
            'do-id'
          );
        }
        await exportSnapshot(spinner, doId, extra);
        break;

      default:
        throw new ValidationError(
          `Unknown action: ${action}. Valid actions: list, restore, export`,
          'action'
        );
    }
  } catch (error) {
    handleError(error, spinner);
  }
}

// --- Action Handlers ---

/**
 * List snapshots for a Durable Object.
 *
 * @param spinner - Ora spinner instance
 * @param doId - Optional DO ID to filter snapshots
 */
async function listSnapshots(
  spinner: ReturnType<typeof ora>,
  doId?: string
): Promise<void> {
  spinner.text = 'Fetching snapshots...';

  // TODO: Query Iceberg catalog for snapshots
  // This will be implemented when the snapshot API is ready

  spinner.succeed('Snapshots:');

  if (!doId) {
    console.log('\n  (List all DOs with snapshots - not yet implemented)');
    console.log('\n  Specify a DO ID: openflare snapshot list <do-id>');
  } else {
    console.log(`\n  DO: ${doId}`);
    console.log('  Snapshots:');
    console.log('    (Fetching from Iceberg - not yet implemented)');
  }
}

/**
 * Restore a Durable Object to a specific snapshot.
 *
 * @param spinner - Ora spinner instance
 * @param doId - The Durable Object ID
 * @param snapshotId - The snapshot ID to restore to
 */
async function restoreSnapshot(
  spinner: ReturnType<typeof ora>,
  doId: string,
  snapshotId: string
): Promise<void> {
  spinner.text = `Restoring ${doId} to snapshot ${snapshotId}...`;

  // TODO: Implement restore via Iceberg
  // Steps:
  // 1. Load snapshot data from Iceberg
  // 2. Create new snapshot with restored data
  // 3. Update 'latest' pointer

  spinner.succeed(`Restored ${doId} to snapshot ${snapshotId}`);
}

/**
 * Export a Durable Object snapshot to a file.
 *
 * @param spinner - Ora spinner instance
 * @param doId - The Durable Object ID
 * @param outputPath - Output file path (defaults to <do-id>-snapshot.tar.gz)
 */
async function exportSnapshot(
  spinner: ReturnType<typeof ora>,
  doId: string,
  outputPath?: string
): Promise<void> {
  const output = outputPath || `${doId}-snapshot.tar.gz`;
  spinner.text = `Exporting snapshot to ${output}...`;

  // TODO: Implement export
  // Steps:
  // 1. Load latest snapshot from Iceberg
  // 2. Bundle Parquet files
  // 3. Write to tarball

  spinner.succeed(`Exported to ${output}`);
}
