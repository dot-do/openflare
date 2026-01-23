/**
 * Vercel deployer.
 *
 * Deploys OpenFlare to Vercel Edge Functions.
 *
 * @module deployers/vercel
 */

import { BaseDeployer, type DeployOptions, type DeployContext, type DeployResult } from './base.js';
import { execPromise } from '../utils/exec.js';

/**
 * Deployer for Vercel platform.
 *
 * Uses the Vercel CLI to deploy with appropriate flags
 * for production vs preview environments.
 */
export class VercelDeployer extends BaseDeployer {
  readonly platform = 'vercel' as const;
  readonly displayName = 'Vercel';
  readonly requiresAuth = true;

  /**
   * Execute Vercel deployment.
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

    spinner.text = 'Running vercel deploy...';

    // Deploy with prod flag for production, skip confirmation
    const prodFlag = options.env === 'production' ? '--prod' : '';
    const command = `vercel deploy ${prodFlag} --yes`.trim();
    await execPromise(command, { cwd });

    spinner.succeed('Deployed to Vercel');

    return {
      success: true,
      metadata: {
        isProduction: options.env === 'production',
      },
    };
  }
}
