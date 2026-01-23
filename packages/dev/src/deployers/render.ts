/**
 * Render deployer.
 *
 * Deploys OpenFlare to Render using the Render API.
 *
 * @module deployers/render
 */

import { BaseDeployer, type DeployOptions, type DeployContext, type DeployResult } from './base.js';
import { DeploymentError, ConfigurationError } from '../utils/errors.js';

/**
 * Render API base URL.
 */
const RENDER_API_URL = 'https://api.render.com/v1';

/**
 * Deployer for Render platform.
 *
 * Triggers deployments via the Render API. Requires RENDER_API_KEY
 * and RENDER_SERVICE_ID environment variables.
 */
export class RenderDeployer extends BaseDeployer {
  readonly platform = 'render' as const;
  readonly displayName = 'Render';
  readonly requiresAuth = true;

  /**
   * Execute Render deployment via API.
   *
   * @param options - Deployment options
   * @param context - Deployment context
   * @returns Deployment result
   */
  protected async executeDeployment(
    options: DeployOptions,
    context: DeployContext
  ): Promise<DeployResult> {
    const { spinner } = context;

    spinner.text = 'Triggering Render deployment...';

    // Get required environment variables
    const renderApiKey = process.env.RENDER_API_KEY;
    const serviceId = process.env.RENDER_SERVICE_ID;

    if (!renderApiKey) {
      throw new ConfigurationError(
        'RENDER_API_KEY environment variable is required',
        'RENDER_API_KEY'
      );
    }

    if (!serviceId) {
      throw new ConfigurationError(
        'RENDER_SERVICE_ID environment variable is required',
        'RENDER_SERVICE_ID'
      );
    }

    // Trigger deployment via API
    const response = await fetch(`${RENDER_API_URL}/services/${serviceId}/deploys`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${renderApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ clearCache: false }),
    });

    if (!response.ok) {
      throw new DeploymentError(
        `Render API error: ${response.status} ${response.statusText}`,
        this.platform
      );
    }

    const data = await response.json() as { id?: string };

    spinner.succeed('Deployed to Render');

    return {
      success: true,
      deploymentId: data.id,
      metadata: {
        serviceId,
      },
    };
  }
}
