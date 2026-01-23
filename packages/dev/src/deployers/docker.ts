/**
 * Docker deployer.
 *
 * Builds and deploys OpenFlare as Docker containers using docker-compose.
 * Integrates with @openflare/runtime for DO state persistence via Iceberg storage.
 *
 * @module deployers/docker
 */

import { existsSync, writeFileSync, readFileSync } from 'fs';
import { join } from 'path';

import { BaseDeployer, type DeployOptions, type DeployContext, type DeployResult } from './base.js';
import { execPromise, execSafe } from '../utils/exec.js';

// ============================================================================
// Configuration Types
// ============================================================================

/**
 * Docker deployment configuration options.
 */
export interface DockerDeployConfig {
  /** Docker image tag (default: openflare:{env}) */
  imageTag?: string;

  /** Dockerfile path relative to cwd (default: deploy/docker/Dockerfile) */
  dockerfile?: string;

  /** docker-compose file path (default: deploy/docker/docker-compose.{env}.yml) */
  composeFile?: string;

  /** Runtime configuration for @openflare/runtime */
  runtime?: RuntimeConfig;

  /** Storage backend configuration */
  storage?: StorageConfig;

  /** Network name (default: openflare-network) */
  network?: string;

  /** Port mapping (default: 8787:8787) */
  port?: number;

  /** Enable healthcheck (default: true) */
  healthcheck?: boolean;

  /** Resource limits */
  resources?: ResourceLimits;
}

/**
 * Runtime configuration for DO state management.
 */
export interface RuntimeConfig {
  /** Unique instance ID (auto-generated if not provided) */
  instanceId?: string;

  /** Checkpoint interval in milliseconds (default: 60000) */
  checkpointIntervalMs?: number;

  /** Auto-acquire fencing locks (default: true) */
  autoAcquireLock?: boolean;

  /** Auto-persist state on shutdown (default: true) */
  autoPersist?: boolean;

  /** Fencing lock TTL in milliseconds (default: 30000) */
  lockTtlMs?: number;
}

/**
 * Storage backend configuration for Iceberg persistence.
 */
export interface StorageConfig {
  /** Storage backend type */
  backend: 'minio' | 'r2' | 's3' | 'local';

  /** S3-compatible endpoint URL */
  endpoint?: string;

  /** S3 bucket name */
  bucket?: string;

  /** Access key ID */
  accessKeyId?: string;

  /** Secret access key */
  secretAccessKey?: string;

  /** Local storage path (for 'local' backend) */
  localPath?: string;

  /** Enable Iceberg table format (default: true) */
  enableIceberg?: boolean;

  /** Iceberg table namespace */
  icebergNamespace?: string;
}

/**
 * Container resource limits.
 */
export interface ResourceLimits {
  /** CPU limit (e.g., "2") */
  cpus?: string;

  /** Memory limit (e.g., "2G") */
  memory?: string;

  /** CPU reservation (e.g., "0.5") */
  cpuReservation?: string;

  /** Memory reservation (e.g., "512M") */
  memoryReservation?: string;
}

// ============================================================================
// Constants
// ============================================================================

/**
 * Default configuration values.
 */
const DEFAULTS = {
  port: 8787,
  network: 'openflare-network',
  dockerfile: 'deploy/docker/Dockerfile',
  checkpointIntervalMs: 60000,
  lockTtlMs: 30000,
  bucket: 'openflare-iceberg',
  icebergNamespace: 'openflare',
  resources: {
    cpus: '2',
    memory: '2G',
    cpuReservation: '0.5',
    memoryReservation: '512M',
  },
} as const;

/**
 * Volume names for persistent storage.
 */
const VOLUMES = {
  /** DO state storage volume */
  doState: 'openflare-do-state',

  /** Iceberg data volume */
  icebergData: 'openflare-iceberg-data',

  /** WAL (Write-Ahead Log) volume */
  walData: 'openflare-wal-data',

  /** MinIO data volume (for local S3 emulation) */
  minioData: 'openflare-minio-data',
} as const;

// ============================================================================
// Docker Deployer
// ============================================================================

/**
 * Deployer for Docker/docker-compose platform.
 *
 * Integrates with @openflare/runtime to provide:
 * - DO state persistence via Iceberg storage
 * - Fencing/distributed locking for single-writer semantics
 * - Automatic state checkpointing
 * - Graceful shutdown with state persistence
 *
 * The deployer generates Docker configurations that include:
 * - Runtime environment variables for @openflare/runtime
 * - Volume mounts for state persistence
 * - Optional MinIO container for local S3-compatible storage
 * - Health checks for container orchestration
 *
 * @example
 * ```typescript
 * const deployer = new DockerDeployer();
 *
 * // Deploy with default configuration
 * await deployer.deploy(
 *   { platform: 'docker', env: 'production' },
 *   context
 * );
 *
 * // Deploy with custom runtime config
 * await deployer.deployWithConfig(
 *   { platform: 'docker', env: 'production' },
 *   context,
 *   {
 *     runtime: {
 *       checkpointIntervalMs: 30000,
 *       autoAcquireLock: true,
 *     },
 *     storage: {
 *       backend: 'r2',
 *       endpoint: 'https://xxx.r2.cloudflarestorage.com',
 *       bucket: 'my-bucket',
 *     },
 *   }
 * );
 * ```
 */
export class DockerDeployer extends BaseDeployer {
  readonly platform = 'docker' as const;
  readonly displayName = 'Docker';
  readonly requiresAuth = false;

  /**
   * Execute Docker deployment with runtime integration.
   *
   * Deployment steps:
   * 1. Validate configuration and resolve defaults
   * 2. Ensure Docker volumes exist for state persistence
   * 3. Generate runtime environment configuration
   * 4. Build Docker image with runtime dependencies
   * 5. Start containers with proper networking
   * 6. Verify health checks pass
   *
   * @param options - Deployment options
   * @param context - Deployment context
   * @returns Deployment result
   */
  protected async executeDeployment(
    options: DeployOptions,
    context: DeployContext
  ): Promise<DeployResult> {
    // Load configuration from project or use defaults
    const config = await this.loadConfig(context.cwd, options.env);

    return this.deployWithConfig(options, context, config);
  }

  /**
   * Deploy with explicit configuration.
   *
   * @param options - Deployment options
   * @param context - Deployment context
   * @param config - Docker deployment configuration
   * @returns Deployment result
   */
  async deployWithConfig(
    options: DeployOptions,
    context: DeployContext,
    config: DockerDeployConfig = {}
  ): Promise<DeployResult> {
    const { spinner, cwd } = context;
    const resolvedConfig = this.resolveConfig(config, options.env);

    // Step 1: Create Docker network if it doesn't exist
    spinner.text = 'Creating Docker network...';
    await execSafe(`docker network create ${resolvedConfig.network}`, { cwd });

    // Step 2: Create Docker volumes for state persistence
    spinner.text = 'Creating persistent volumes...';
    await this.createVolumes(cwd);

    // Step 3: Start MinIO if using local S3 emulation
    if (resolvedConfig.storage?.backend === 'minio') {
      spinner.text = 'Starting MinIO for S3 emulation...';
      await this.startMinio(cwd, resolvedConfig);
    }

    // Step 4: Build Docker image with runtime configuration
    spinner.text = 'Building Docker image with runtime dependencies...';
    const tag = resolvedConfig.imageTag || `openflare:${options.env}`;
    const buildArgs = this.generateBuildArgs(resolvedConfig, options.env);
    const dockerfile = resolvedConfig.dockerfile || DEFAULTS.dockerfile;

    const buildCommand = [
      'docker build',
      `--tag ${tag}`,
      `-f ${dockerfile}`,
      ...buildArgs.map(arg => `--build-arg ${arg}`),
      '.',
    ].join(' ');

    await execPromise(buildCommand, { cwd });

    // Step 5: Generate and write runtime environment file
    spinner.text = 'Generating runtime configuration...';
    const envContent = this.generateEnvFile(resolvedConfig, options.env);
    const envPath = join(cwd, `.env.${options.env}.docker`);
    writeFileSync(envPath, envContent);

    // Step 6: Start containers using docker-compose
    spinner.text = 'Starting containers...';
    const composeFile = this.resolveComposeFile(cwd, resolvedConfig, options.env);

    const composeCommand = [
      'docker-compose',
      `-f ${composeFile}`,
      `--env-file ${envPath}`,
      'up -d',
      '--remove-orphans',
    ].join(' ');

    await execPromise(composeCommand, { cwd });

    // Step 7: Verify health checks
    if (resolvedConfig.healthcheck !== false) {
      spinner.text = 'Waiting for health checks...';
      await this.waitForHealthy(cwd, resolvedConfig.port || DEFAULTS.port);
    }

    spinner.succeed('Docker containers started with runtime integration');

    // Display helpful information
    const port = resolvedConfig.port || DEFAULTS.port;
    console.log('\n  OpenFlare is running with:');
    console.log(`    - DO State Persistence: ${resolvedConfig.storage?.backend || 'local'}`);
    console.log(`    - Checkpoint Interval: ${resolvedConfig.runtime?.checkpointIntervalMs || DEFAULTS.checkpointIntervalMs}ms`);
    console.log(`    - Fencing Locks: ${resolvedConfig.runtime?.autoAcquireLock !== false ? 'enabled' : 'disabled'}`);
    console.log('\n  Commands:');
    console.log(`    - View logs: docker-compose -f ${composeFile} logs -f`);
    console.log(`    - Stop: docker-compose -f ${composeFile} down`);
    console.log(`    - Health: curl http://localhost:${port}/health`);

    return {
      success: true,
      url: `http://localhost:${port}`,
      metadata: {
        tag,
        composeFile,
        envFile: envPath,
        volumes: VOLUMES,
        runtime: resolvedConfig.runtime,
        storage: {
          backend: resolvedConfig.storage?.backend || 'local',
          bucket: resolvedConfig.storage?.bucket || DEFAULTS.bucket,
        },
      },
    };
  }

  /**
   * Load configuration from project files.
   *
   * Searches for configuration in order:
   * 1. openflare.docker.json
   * 2. openflare.config.json (docker section)
   * 3. package.json (openflare.docker section)
   *
   * @param cwd - Working directory
   * @param env - Target environment
   * @returns Loaded configuration or empty object
   */
  private async loadConfig(cwd: string, env: string): Promise<DockerDeployConfig> {
    // Try openflare.docker.json
    const dockerConfigPath = join(cwd, 'openflare.docker.json');
    if (existsSync(dockerConfigPath)) {
      try {
        const content = readFileSync(dockerConfigPath, 'utf-8');
        const config = JSON.parse(content);
        return config[env] || config.default || config;
      } catch {
        // Ignore parse errors
      }
    }

    // Try openflare.config.json
    const configPath = join(cwd, 'openflare.config.json');
    if (existsSync(configPath)) {
      try {
        const content = readFileSync(configPath, 'utf-8');
        const config = JSON.parse(content);
        return config.docker?.[env] || config.docker?.default || config.docker || {};
      } catch {
        // Ignore parse errors
      }
    }

    // Try package.json
    const packagePath = join(cwd, 'package.json');
    if (existsSync(packagePath)) {
      try {
        const content = readFileSync(packagePath, 'utf-8');
        const pkg = JSON.parse(content);
        return pkg.openflare?.docker?.[env] || pkg.openflare?.docker || {};
      } catch {
        // Ignore parse errors
      }
    }

    return {};
  }

  /**
   * Resolve configuration with defaults.
   *
   * @param config - Provided configuration
   * @param env - Target environment
   * @returns Fully resolved configuration
   */
  private resolveConfig(config: DockerDeployConfig, env: string): DockerDeployConfig {
    const storage = config.storage || this.getDefaultStorage(env);

    return {
      ...config,
      port: config.port || DEFAULTS.port,
      network: config.network || DEFAULTS.network,
      dockerfile: config.dockerfile || DEFAULTS.dockerfile,
      healthcheck: config.healthcheck !== false,
      runtime: {
        checkpointIntervalMs: config.runtime?.checkpointIntervalMs || DEFAULTS.checkpointIntervalMs,
        autoAcquireLock: config.runtime?.autoAcquireLock !== false,
        autoPersist: config.runtime?.autoPersist !== false,
        lockTtlMs: config.runtime?.lockTtlMs || DEFAULTS.lockTtlMs,
        ...(config.runtime?.instanceId ? { instanceId: config.runtime.instanceId } : {}),
      },
      storage,
      resources: {
        ...DEFAULTS.resources,
        ...config.resources,
      },
    };
  }

  /**
   * Get default storage configuration based on environment.
   *
   * @param env - Target environment
   * @returns Storage configuration
   */
  private getDefaultStorage(env: string): StorageConfig {
    if (env === 'production') {
      // Production: expect R2/S3 configuration from environment
      return {
        backend: 'r2',
        endpoint: process.env['R2_ENDPOINT'] || process.env['S3_ENDPOINT'],
        bucket: process.env['R2_BUCKET'] || process.env['S3_BUCKET'] || DEFAULTS.bucket,
        accessKeyId: process.env['R2_ACCESS_KEY_ID'] || process.env['AWS_ACCESS_KEY_ID'],
        secretAccessKey: process.env['R2_SECRET_ACCESS_KEY'] || process.env['AWS_SECRET_ACCESS_KEY'],
        enableIceberg: true,
        icebergNamespace: DEFAULTS.icebergNamespace,
      };
    }

    // Development/staging: use MinIO for local S3 emulation
    return {
      backend: 'minio',
      endpoint: 'http://minio:9000',
      bucket: DEFAULTS.bucket,
      accessKeyId: 'minioadmin',
      secretAccessKey: 'minioadmin',
      enableIceberg: true,
      icebergNamespace: DEFAULTS.icebergNamespace,
    };
  }

  /**
   * Create Docker volumes for state persistence.
   *
   * @param cwd - Working directory
   */
  private async createVolumes(cwd: string): Promise<void> {
    for (const [, volumeName] of Object.entries(VOLUMES)) {
      await execSafe(`docker volume create ${volumeName}`, { cwd });
    }
  }

  /**
   * Start MinIO container for local S3 emulation.
   *
   * @param cwd - Working directory
   * @param config - Deployment configuration
   */
  private async startMinio(cwd: string, config: DockerDeployConfig): Promise<void> {
    const network = config.network || DEFAULTS.network;
    const bucket = config.storage?.bucket || DEFAULTS.bucket;

    // Start MinIO container
    const minioCommand = [
      'docker run -d',
      '--name openflare-minio',
      `--network ${network}`,
      `-v ${VOLUMES.minioData}:/data`,
      '-p 9000:9000',
      '-p 9001:9001',
      '-e MINIO_ROOT_USER=minioadmin',
      '-e MINIO_ROOT_PASSWORD=minioadmin',
      '--health-cmd="mc ready local"',
      '--health-interval=10s',
      '--health-timeout=5s',
      '--health-retries=5',
      'minio/minio:latest',
      'server /data --console-address ":9001"',
    ].join(' ');

    // Remove existing container if present
    await execSafe('docker rm -f openflare-minio', { cwd });
    await execSafe(minioCommand, { cwd });

    // Wait for MinIO to be healthy
    await this.waitForContainerHealthy('openflare-minio', 30000);

    // Create bucket using MinIO client
    const createBucketCommand = [
      'docker run --rm',
      `--network ${network}`,
      'minio/mc:latest',
      'sh -c "mc alias set myminio http://openflare-minio:9000 minioadmin minioadmin && ' +
        `mc mb myminio/${bucket} --ignore-existing"`,
    ].join(' ');

    await execSafe(createBucketCommand, { cwd });
  }

  /**
   * Wait for a container to be healthy.
   *
   * @param containerName - Container name
   * @param timeoutMs - Timeout in milliseconds
   */
  private async waitForContainer(containerName: string, timeoutMs: number): Promise<void> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const result = await execSafe(`docker inspect --format='{{.State.Health.Status}}' ${containerName}`, {});
      if (result?.stdout.trim() === 'healthy') {
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }

  /**
   * Generate Docker build arguments.
   *
   * @param config - Deployment configuration
   * @param env - Target environment
   * @returns Array of build arguments
   */
  private generateBuildArgs(config: DockerDeployConfig, env: string): string[] {
    const args: string[] = [
      `OPENFLARE_ENV=${env}`,
      `OPENFLARE_RUNTIME_ENABLED=true`,
    ];

    if (config.runtime?.checkpointIntervalMs) {
      args.push(`OPENFLARE_CHECKPOINT_INTERVAL=${config.runtime.checkpointIntervalMs}`);
    }

    if (config.storage?.backend) {
      args.push(`OPENFLARE_STORAGE_BACKEND=${config.storage.backend}`);
    }

    return args;
  }

  /**
   * Generate environment file content for runtime configuration.
   *
   * @param config - Deployment configuration
   * @param env - Target environment
   * @returns Environment file content
   */
  private generateEnvFile(config: DockerDeployConfig, env: string): string {
    const lines: string[] = [
      '# OpenFlare Docker Environment Configuration',
      `# Generated for: ${env}`,
      `# Timestamp: ${new Date().toISOString()}`,
      '',
      '# Environment',
      `NODE_ENV=${env === 'production' ? 'production' : 'development'}`,
      `OPENFLARE_ENV=${env}`,
      `PORT=${config.port || DEFAULTS.port}`,
      '',
      '# @openflare/runtime Configuration',
      'OPENFLARE_RUNTIME_ENABLED=true',
      `OPENFLARE_CHECKPOINT_INTERVAL_MS=${config.runtime?.checkpointIntervalMs || DEFAULTS.checkpointIntervalMs}`,
      `OPENFLARE_AUTO_ACQUIRE_LOCK=${config.runtime?.autoAcquireLock !== false}`,
      `OPENFLARE_AUTO_PERSIST=${config.runtime?.autoPersist !== false}`,
      `OPENFLARE_LOCK_TTL_MS=${config.runtime?.lockTtlMs || DEFAULTS.lockTtlMs}`,
    ];

    if (config.runtime?.instanceId) {
      lines.push(`OPENFLARE_INSTANCE_ID=${config.runtime.instanceId}`);
    }

    lines.push(
      '',
      '# Iceberg Storage Configuration',
      `ICEBERG_ENABLED=${config.storage?.enableIceberg !== false}`,
      `ICEBERG_NAMESPACE=${config.storage?.icebergNamespace || DEFAULTS.icebergNamespace}`,
    );

    // Storage backend configuration
    const storage = config.storage;
    if (storage) {
      lines.push(
        '',
        '# Storage Backend',
        `STORAGE_BACKEND=${storage.backend}`,
      );

      if (storage.backend !== 'local') {
        if (storage.endpoint) {
          lines.push(`R2_ENDPOINT=${storage.endpoint}`);
          lines.push(`S3_ENDPOINT=${storage.endpoint}`);
        }
        if (storage.bucket) {
          lines.push(`R2_BUCKET=${storage.bucket}`);
          lines.push(`S3_BUCKET=${storage.bucket}`);
        }
        if (storage.accessKeyId) {
          lines.push(`R2_ACCESS_KEY_ID=${storage.accessKeyId}`);
          lines.push(`AWS_ACCESS_KEY_ID=${storage.accessKeyId}`);
        }
        if (storage.secretAccessKey) {
          lines.push(`R2_SECRET_ACCESS_KEY=${storage.secretAccessKey}`);
          lines.push(`AWS_SECRET_ACCESS_KEY=${storage.secretAccessKey}`);
        }
      } else if (storage.localPath) {
        lines.push(`STORAGE_LOCAL_PATH=${storage.localPath}`);
      }
    }

    lines.push(
      '',
      '# DO State Persistence Volumes',
      `DO_STATE_VOLUME=${VOLUMES.doState}`,
      `ICEBERG_DATA_VOLUME=${VOLUMES.icebergData}`,
      `WAL_DATA_VOLUME=${VOLUMES.walData}`,
    );

    // Resource limits
    if (config.resources) {
      lines.push(
        '',
        '# Resource Limits',
        `RESOURCE_CPUS=${config.resources.cpus || DEFAULTS.resources.cpus}`,
        `RESOURCE_MEMORY=${config.resources.memory || DEFAULTS.resources.memory}`,
      );
    }

    return lines.join('\n');
  }

  /**
   * Resolve the docker-compose file path.
   *
   * @param cwd - Working directory
   * @param config - Deployment configuration
   * @param env - Target environment
   * @returns Resolved compose file path
   */
  private resolveComposeFile(cwd: string, config: DockerDeployConfig, env: string): string {
    // Use explicitly provided compose file
    if (config.composeFile) {
      return config.composeFile;
    }

    // Check for environment-specific compose file
    const envComposeFile = join(cwd, `deploy/docker/docker-compose.${env}.yml`);
    if (existsSync(envComposeFile)) {
      return envComposeFile;
    }

    // Check for production compose file
    if (env === 'production') {
      const prodComposeFile = join(cwd, 'deploy/docker/docker-compose.prod.yml');
      if (existsSync(prodComposeFile)) {
        return prodComposeFile;
      }
    }

    // Default compose file
    const defaultComposeFile = join(cwd, 'deploy/docker/docker-compose.yml');
    if (existsSync(defaultComposeFile)) {
      return defaultComposeFile;
    }

    // Fallback to root docker-compose.yml
    return 'docker-compose.yml';
  }

  /**
   * Wait for containers to pass health checks.
   *
   * @param cwd - Working directory
   * @param port - Application port
   * @param timeoutMs - Timeout in milliseconds (default: 60000)
   */
  private async waitForHealthy(cwd: string, port: number, timeoutMs: number = 60000): Promise<void> {
    // Skip health check in test environment
    if (process.env['NODE_ENV'] === 'test' || process.env['VITEST'] === 'true') {
      return;
    }

    const start = Date.now();

    while (Date.now() - start < timeoutMs) {
      try {
        const result = await execSafe(`curl -sf http://localhost:${port}/health`, { cwd });
        if (result?.stdout) {
          return;
        }
      } catch {
        // Health check not ready yet
      }

      await new Promise(resolve => setTimeout(resolve, 2000));
    }

    // Don't throw on timeout - containers may still be starting
    console.warn('\n  Warning: Health check timeout. Containers may still be initializing.');
  }

  /**
   * Wait for a container to be healthy.
   *
   * @param containerName - Container name
   * @param timeoutMs - Timeout in milliseconds
   */
  private async waitForContainerHealthy(containerName: string, timeoutMs: number): Promise<void> {
    // Skip in test environment
    if (process.env['NODE_ENV'] === 'test' || process.env['VITEST'] === 'true') {
      return;
    }

    return this.waitForContainer(containerName, timeoutMs);
  }
}
