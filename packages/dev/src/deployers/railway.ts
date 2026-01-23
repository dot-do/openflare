/**
 * Railway deployer.
 *
 * Deploys OpenFlare to Railway with environment variables.
 *
 * @module deployers/railway
 */

import { BaseDeployer, type DeployOptions, type DeployContext, type DeployResult } from './base.js';
import { execPromise } from '../utils/exec.js';

/**
 * Deployer for Railway platform.
 *
 * Uses the Railway CLI to set environment variables and deploy
 * in detached mode.
 */
export class RailwayDeployer extends BaseDeployer {
  readonly platform = 'railway' as const;
  readonly displayName = 'Railway';
  readonly requiresAuth = true;

  /**
   * Execute Railway deployment.
   *
   * 1. Sets environment variables
   * 2. Deploys in detached mode to the specified environment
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

    // Set environment variables
    spinner.text = 'Setting environment variables...';
    await execPromise(`railway variables set OPENFLARE_ENV=${options.env}`, { cwd });

    // Deploy
    spinner.text = 'Running railway up...';
    const command = `railway up --environment ${options.env} --detach`;
    await execPromise(command, { cwd });

    spinner.succeed('Deployed to Railway');

    return {
      success: true,
      metadata: {
        environment: options.env,
      },
    };
  }
}
