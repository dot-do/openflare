/**
 * Deploy command implementation.
 *
 * Handles deployment to multiple platforms using a unified deployer interface.
 *
 * @module commands/deploy
 */

import ora from 'ora';
import { getStoredToken } from './auth.js';
import { getDeployer, type Platform, type DeployOptions as BaseDeployOptions } from '../deployers/index.js';
import { handleError, ValidationError } from '../utils/errors.js';

/**
 * Options for the deploy command.
 */
export interface DeployOptions {
  /** Target platform for deployment */
  platform: Platform;
  /** Deployment environment (development, staging, production) */
  env: string;
  /** Whether to perform a dry run without making changes */
  dryRun?: boolean;
}

/**
 * Deploy to a platform.
 *
 * Validates the platform, checks authentication where required,
 * and delegates to the appropriate platform deployer.
 *
 * @param options - Deployment options including platform, environment, and dry-run flag
 *
 * @example
 * ```ts
 * // Deploy to Cloudflare production
 * await deploy({ platform: 'cloudflare', env: 'production' });
 *
 * // Dry run for Docker staging
 * await deploy({ platform: 'docker', env: 'staging', dryRun: true });
 * ```
 */
export async function deploy(options: DeployOptions): Promise<void> {
  const spinner = ora(`Deploying to ${options.platform}...`).start();

  try {
    // Validate platform
    const deployer = getDeployer(options.platform);

    // Get authentication status
    const token = getStoredToken();
    const isAuthenticated = token !== null;

    // Create deployment context
    const context = {
      spinner,
      cwd: process.cwd(),
      isAuthenticated,
      token,
    };

    // Execute deployment
    const result = await deployer.deploy(options, context);

    if (!result.success) {
      throw new ValidationError('Deployment returned unsuccessful result');
    }
  } catch (error) {
    handleError(error, spinner);
  }
}
