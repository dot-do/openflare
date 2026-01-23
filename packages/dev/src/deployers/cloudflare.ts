/**
 * Cloudflare Workers deployer.
 *
 * Deploys Durable Objects to Cloudflare Workers using wrangler.
 *
 * @module deployers/cloudflare
 */

import { BaseDeployer, type DeployOptions, type DeployContext, type DeployResult } from './base.js';
import { execPromise } from '../utils/exec.js';

/**
 * Deployer for Cloudflare Workers platform.
 *
 * Uses wrangler CLI to deploy Workers with Durable Objects.
 * Requires Cloudflare authentication via wrangler login or environment variables.
 */
export class CloudflareDeployer extends BaseDeployer {
  readonly platform = 'cloudflare' as const;
  readonly displayName = 'Cloudflare Workers';
  readonly requiresAuth = true;

  /**
   * Execute Cloudflare deployment using wrangler.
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

    spinner.text = 'Running wrangler deploy...';

    // Run wrangler deploy with environment flag
    const command = `wrangler deploy --env ${options.env}`;
    await execPromise(command, { cwd });

    spinner.succeed('Deployed to Cloudflare Workers');

    return {
      success: true,
      metadata: {
        environment: options.env,
      },
    };
  }
}
