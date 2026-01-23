#!/usr/bin/env node

/**
 * OpenFlare CLI
 *
 * Deploy Durable Objects to any platform with Iceberg snapshot support.
 *
 * @example
 * ```bash
 * # Authenticate
 * openflare login
 *
 * # Deploy to Cloudflare Workers
 * openflare deploy --platform cloudflare --env production
 *
 * # Deploy to Docker
 * openflare deploy --platform docker --env staging
 *
 * # Manage snapshots
 * openflare snapshot list
 * openflare snapshot restore <do-id> <snapshot-id>
 * ```
 *
 * @module cli
 */

import { Command } from 'commander';
import { login, logout, token } from './commands/auth.js';
import { deploy } from './commands/deploy.js';
import { config } from './commands/config.js';
import { snapshot } from './commands/snapshot.js';
import { SUPPORTED_PLATFORMS } from './deployers/index.js';

/**
 * CLI version from package.json.
 */
const VERSION = '0.1.0-alpha.1';

/**
 * Create and configure the CLI program.
 */
function createProgram(): Command {
  const program = new Command();

  program
    .name('openflare')
    .description('Deploy Durable Objects to any platform with Iceberg snapshots')
    .version(VERSION);

  // --- Authentication Commands ---

  program
    .command('login')
    .description('Authenticate with OpenFlare via OAuth')
    .addHelpText('after', `
Examples:
  $ openflare login
  Opens browser for authentication`)
    .action(login);

  program
    .command('logout')
    .description('Clear stored authentication credentials')
    .action(logout);

  program
    .command('token')
    .description('Print current JWT token (for debugging)')
    .action(token);

  // --- Deploy Command ---

  program
    .command('deploy')
    .description('Deploy to a platform')
    .option(
      '-p, --platform <platform>',
      `Target platform (${SUPPORTED_PLATFORMS.join(', ')})`,
      'cloudflare'
    )
    .option(
      '-e, --env <env>',
      'Environment (development, staging, production)',
      'production'
    )
    .option(
      '--dry-run',
      'Show what would be deployed without deploying'
    )
    .addHelpText('after', `
Examples:
  $ openflare deploy
  Deploy to Cloudflare production (default)

  $ openflare deploy --platform docker --env staging
  Deploy to Docker with staging configuration

  $ openflare deploy --platform k8s --dry-run
  Show Kubernetes deployment plan without executing

Supported Platforms:
  cloudflare  - Cloudflare Workers with Durable Objects
  docker      - Docker containers with docker-compose
  k8s         - Kubernetes with Helm charts
  fly         - fly.io with persistent volumes
  vercel      - Vercel Edge Functions
  render      - Render Docker deployment
  railway     - Railway deployment`)
    .action(deploy);

  // --- Config Commands ---

  const configCmd = program
    .command('config')
    .description('Manage CLI configuration');

  configCmd
    .command('set <key> <value>')
    .description('Set a configuration value')
    .addHelpText('after', `
Examples:
  $ openflare config set storage.bucket my-bucket
  $ openflare config set iceberg.autoCheckpoint true
  $ openflare config set iceberg.checkpointIntervalMs 30000`)
    .action((key, value) => config('set', key, value));

  configCmd
    .command('get <key>')
    .description('Get a configuration value')
    .action((key) => config('get', key));

  configCmd
    .command('list')
    .description('List all configuration as JSON')
    .action(() => config('list'));

  configCmd
    .command('reset')
    .description('Reset configuration to defaults')
    .action(() => config('reset'));

  // --- Snapshot Commands ---

  const snapshotCmd = program
    .command('snapshot')
    .description('Manage Iceberg snapshots for Durable Objects');

  snapshotCmd
    .command('list [do-id]')
    .description('List snapshots (optionally for a specific DO)')
    .addHelpText('after', `
Examples:
  $ openflare snapshot list
  List all DOs with snapshots

  $ openflare snapshot list my-do-id
  List snapshots for a specific DO`)
    .action((doId) => snapshot('list', doId));

  snapshotCmd
    .command('restore <do-id> <snapshot-id>')
    .description('Restore a DO to a specific snapshot')
    .addHelpText('after', `
Example:
  $ openflare snapshot restore my-do-id snap-123
  Restore the DO to the specified snapshot`)
    .action((doId, snapshotId) => snapshot('restore', doId, snapshotId));

  snapshotCmd
    .command('export <do-id>')
    .description('Export snapshot to a file')
    .option('-o, --output <file>', 'Output file path')
    .addHelpText('after', `
Examples:
  $ openflare snapshot export my-do-id
  Export to my-do-id-snapshot.tar.gz

  $ openflare snapshot export my-do-id -o backup.tar.gz
  Export to custom file path`)
    .action((doId, options) => snapshot('export', doId, options.output));

  return program;
}

// --- Main Entry Point ---

const program = createProgram();
program.parse();
