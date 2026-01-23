/**
 * Platform deployers module.
 *
 * Provides a unified interface for deploying to multiple platforms.
 *
 * @module deployers
 */

import { BaseDeployer, type Platform, type DeployOptions, type DeployContext, type DeployResult } from './base.js';
import { CloudflareDeployer } from './cloudflare.js';
import { DockerDeployer } from './docker.js';
import { KubernetesDeployer } from './kubernetes.js';
import { FlyDeployer } from './fly.js';
import { VercelDeployer } from './vercel.js';
import { RenderDeployer } from './render.js';
import { RailwayDeployer } from './railway.js';
import { ValidationError } from '../utils/errors.js';

// Re-export types
export { BaseDeployer, type Platform, type DeployOptions, type DeployContext, type DeployResult };

/**
 * Registry of available deployers keyed by platform name.
 */
const deployers: Record<Platform, BaseDeployer> = {
  cloudflare: new CloudflareDeployer(),
  docker: new DockerDeployer(),
  k8s: new KubernetesDeployer(),
  fly: new FlyDeployer(),
  vercel: new VercelDeployer(),
  render: new RenderDeployer(),
  railway: new RailwayDeployer(),
};

/**
 * List of all supported platforms.
 */
export const SUPPORTED_PLATFORMS: Platform[] = Object.keys(deployers) as Platform[];

/**
 * Get a deployer for the specified platform.
 *
 * @param platform - The platform to get a deployer for
 * @returns The deployer instance
 * @throws ValidationError if the platform is not supported
 *
 * @example
 * ```ts
 * const deployer = getDeployer('cloudflare');
 * await deployer.deploy(options, context);
 * ```
 */
export function getDeployer(platform: Platform): BaseDeployer {
  const deployer = deployers[platform];
  if (!deployer) {
    throw new ValidationError(
      `Unknown platform: ${platform}. Supported platforms: ${SUPPORTED_PLATFORMS.join(', ')}`,
      'platform'
    );
  }
  return deployer;
}

/**
 * Check if a platform is supported.
 *
 * @param platform - The platform to check
 * @returns True if the platform is supported
 */
export function isPlatformSupported(platform: string): platform is Platform {
  return platform in deployers;
}
