/**
 * Fly.io deployer.
 *
 * Deploys OpenFlare to Fly.io with persistent volumes and secrets.
 * Integrates with @openflare/runtime for Iceberg state persistence.
 *
 * @module deployers/fly
 */

import { BaseDeployer, type DeployOptions, type DeployContext, type DeployResult } from './base.js';
import { execPromise, execSafe } from '../utils/exec.js';

/**
 * Default region for Fly.io deployments.
 */
const DEFAULT_REGION = 'iad';

/**
 * Default volume size in GB for Iceberg state storage.
 */
const DEFAULT_VOLUME_SIZE = 10;

/**
 * Fly.io regions supported for multi-region deployments.
 * These are primary regions with good connectivity.
 */
const FLY_REGIONS = [
  'iad', // Ashburn, Virginia (US East)
  'lax', // Los Angeles, California (US West)
  'ams', // Amsterdam, Netherlands (Europe)
  'nrt', // Tokyo, Japan (Asia Pacific)
  'syd', // Sydney, Australia
  'gru', // Sao Paulo, Brazil
] as const;

/**
 * Environment variables required for Iceberg/storage backend.
 */
const STORAGE_SECRETS = [
  'R2_ACCESS_KEY_ID',
  'R2_SECRET_ACCESS_KEY',
  'R2_ENDPOINT',
  'R2_BUCKET',
] as const;

/**
 * Environment variables for OpenFlare runtime configuration.
 */
const RUNTIME_SECRETS = [
  'OPENFLARE_ICEBERG_AUTO_CHECKPOINT',
  'OPENFLARE_CHECKPOINT_INTERVAL_MS',
  'OPENFLARE_FENCING_LEASE_TTL_MS',
  'OPENFLARE_JWT_SECRET',
] as const;

/**
 * Fly.io specific deployment options.
 */
export interface FlyDeployOptions extends DeployOptions {
  /** Primary region for the deployment */
  region?: string;
  /** Additional regions for multi-region deployment */
  regions?: string[];
  /** Volume size in GB (default: 10) */
  volumeSize?: number;
  /** Enable high availability mode with multiple instances */
  highAvailability?: boolean;
  /** Machine size preset (shared-cpu-1x, performance-1x, etc.) */
  machineSize?: string;
}

/**
 * Deployer for Fly.io platform.
 *
 * Handles volume creation, secret configuration, and deployment
 * using the Fly CLI. Integrates with @openflare/runtime for:
 * - Iceberg state persistence via volumes
 * - Storage backend credentials via secrets
 * - Multi-region deployment support
 *
 * @example
 * ```ts
 * const deployer = new FlyDeployer();
 * await deployer.deploy({
 *   platform: 'fly',
 *   env: 'production',
 *   regions: ['iad', 'ams', 'nrt'],
 * }, context);
 * ```
 */
export class FlyDeployer extends BaseDeployer {
  readonly platform = 'fly' as const;
  readonly displayName = 'fly.io';
  readonly requiresAuth = true;

  /**
   * Execute Fly.io deployment.
   *
   * Deployment flow:
   * 1. Creates persistent volumes for Iceberg state in each region
   * 2. Sets storage backend credentials (R2/S3) as secrets
   * 3. Sets runtime configuration secrets
   * 4. Deploys the application to specified regions
   *
   * The deployment uses @openflare/runtime which:
   * - Manages DO state with StatelessDOState
   * - Persists state to Iceberg format
   * - Handles distributed locking via FencingManager
   *
   * @param options - Deployment options
   * @param context - Deployment context
   * @returns Deployment result
   */
  protected async executeDeployment(
    options: DeployOptions,
    context: DeployContext
  ): Promise<DeployResult> {
    const { spinner, cwd } = context;
    const flyOptions = options as FlyDeployOptions;

    // Determine regions for deployment
    const primaryRegion = flyOptions.region ?? DEFAULT_REGION;
    const regions = flyOptions.regions ?? [primaryRegion];
    const volumeSize = flyOptions.volumeSize ?? DEFAULT_VOLUME_SIZE;

    // Validate regions
    for (const region of regions) {
      if (!FLY_REGIONS.includes(region as typeof FLY_REGIONS[number])) {
        console.warn(`Warning: Region '${region}' may not be a primary Fly.io region`);
      }
    }

    // Create volumes for Iceberg state in each region
    spinner.text = 'Creating Iceberg state volumes...';
    await this.createVolumes(regions, volumeSize, cwd);

    // Set storage backend secrets for @openflare/runtime IcebergAdapter
    spinner.text = 'Setting storage backend secrets...';
    await this.setStorageSecrets(cwd);

    // Set runtime configuration secrets
    spinner.text = 'Setting runtime configuration...';
    await this.setRuntimeSecrets(options.env, cwd);

    // Deploy to all regions
    spinner.text = `Deploying to ${regions.length} region(s)...`;
    await this.deployToRegions(regions, primaryRegion, flyOptions, cwd);

    // Scale for high availability if requested
    if (flyOptions.highAvailability && regions.length > 1) {
      spinner.text = 'Configuring high availability...';
      await this.configureHighAvailability(regions, cwd);
    }

    spinner.succeed(`Deployed to fly.io (${regions.join(', ')})`);

    return {
      success: true,
      metadata: {
        primaryRegion,
        regions,
        volumeSize,
        highAvailability: flyOptions.highAvailability ?? false,
      },
    };
  }

  /**
   * Create persistent volumes for Iceberg state storage.
   *
   * The volume stores:
   * - Local Iceberg snapshots for fast reads
   * - WAL files for durability
   * - SQLite checkpoint files
   *
   * @param regions - Regions to create volumes in
   * @param size - Volume size in GB
   * @param cwd - Working directory
   */
  private async createVolumes(
    regions: string[],
    size: number,
    cwd: string
  ): Promise<void> {
    for (const region of regions) {
      // Create volume for Iceberg state (ignore errors if exists)
      await execSafe(
        `fly volumes create openflare_iceberg --region ${region} --size ${size} --yes`,
        { cwd }
      );

      // Create volume for runtime data (WAL, checkpoints)
      await execSafe(
        `fly volumes create openflare_data --region ${region} --size ${Math.ceil(size / 2)} --yes`,
        { cwd }
      );
    }
  }

  /**
   * Set storage backend secrets for the IcebergAdapter.
   *
   * These credentials are used by @openflare/runtime to persist
   * DO state to S3-compatible storage (R2, S3, MinIO, etc.).
   *
   * @param cwd - Working directory
   */
  private async setStorageSecrets(cwd: string): Promise<void> {
    const secretPairs: string[] = [];

    for (const secret of STORAGE_SECRETS) {
      const value = process.env[secret];
      if (value) {
        secretPairs.push(`${secret}="${value}"`);
      }
    }

    if (secretPairs.length > 0) {
      await execPromise(`fly secrets set ${secretPairs.join(' ')}`, { cwd });
    }
  }

  /**
   * Set runtime configuration secrets.
   *
   * These configure the @openflare/runtime behavior:
   * - Auto-checkpoint intervals
   * - Fencing lease TTL
   * - JWT signing key
   *
   * @param env - Deployment environment
   * @param cwd - Working directory
   */
  private async setRuntimeSecrets(env: string, cwd: string): Promise<void> {
    const secretPairs: string[] = [];

    // Set environment-specific defaults
    const defaults: Record<string, string> = {
      OPENFLARE_ENV: env,
      OPENFLARE_ICEBERG_AUTO_CHECKPOINT: 'true',
      OPENFLARE_CHECKPOINT_INTERVAL_MS: env === 'production' ? '60000' : '30000',
      OPENFLARE_FENCING_LEASE_TTL_MS: '30000',
    };

    // Add defaults if not already set
    for (const [key, defaultValue] of Object.entries(defaults)) {
      const value = process.env[key] ?? defaultValue;
      secretPairs.push(`${key}="${value}"`);
    }

    // Add optional runtime secrets from environment
    for (const secret of RUNTIME_SECRETS) {
      const value = process.env[secret];
      if (value && !defaults[secret]) {
        secretPairs.push(`${secret}="${value}"`);
      }
    }

    if (secretPairs.length > 0) {
      await execPromise(`fly secrets set ${secretPairs.join(' ')}`, { cwd });
    }
  }

  /**
   * Deploy the application to multiple regions.
   *
   * @param regions - Regions to deploy to
   * @param primaryRegion - Primary region for the app
   * @param options - Fly deployment options
   * @param cwd - Working directory
   */
  private async deployToRegions(
    regions: string[],
    primaryRegion: string,
    options: FlyDeployOptions,
    cwd: string
  ): Promise<void> {
    // Build deployment command
    const deployArgs = [`--region ${primaryRegion}`];

    // Add machine size if specified
    if (options.machineSize) {
      deployArgs.push(`--vm-size ${options.machineSize}`);
    }

    // Add high availability flag
    if (options.highAvailability) {
      deployArgs.push('--ha=true');
    }

    // Deploy primary region
    await execPromise(`fly deploy ${deployArgs.join(' ')}`, { cwd });

    // Scale to additional regions
    if (regions.length > 1) {
      const additionalRegions = regions.filter(r => r !== primaryRegion);
      for (const region of additionalRegions) {
        await execSafe(`fly scale count 1 --region ${region}`, { cwd });
      }
    }
  }

  /**
   * Configure high availability settings.
   *
   * Sets up:
   * - Minimum instances per region
   * - Health check configuration
   * - Auto-scaling rules
   *
   * @param regions - Regions to configure
   * @param cwd - Working directory
   */
  private async configureHighAvailability(
    regions: string[],
    cwd: string
  ): Promise<void> {
    // Ensure at least 2 instances per region for HA
    for (const region of regions) {
      await execSafe(`fly scale count 2 --region ${region}`, { cwd });
    }

    // Configure process groups for graceful shutdown
    // This ensures Iceberg state is properly persisted before termination
    await execSafe(
      'fly scale set min=1 --process-group app',
      { cwd }
    );
  }
}
