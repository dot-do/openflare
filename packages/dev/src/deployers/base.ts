/**
 * Abstract base class for platform deployers.
 *
 * Provides a consistent interface for deploying to different platforms
 * with standardized error handling, progress reporting, and configuration.
 *
 * @module deployers/base
 */

import type { Ora } from 'ora';
import { DeploymentError } from '../utils/errors.js';

/**
 * Supported deployment platforms.
 */
export type Platform = 'cloudflare' | 'docker' | 'k8s' | 'fly' | 'vercel' | 'render' | 'railway';

/**
 * Options passed to deploy operations.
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
 * Context provided to deployers during execution.
 */
export interface DeployContext {
  /** Ora spinner instance for progress reporting */
  spinner: Ora;
  /** Current working directory */
  cwd: string;
  /** Whether user is authenticated */
  isAuthenticated: boolean;
  /** JWT token if authenticated */
  token?: string | null;
}

/**
 * Result of a deployment operation.
 */
export interface DeployResult {
  /** Whether the deployment succeeded */
  success: boolean;
  /** Deployment URL if available */
  url?: string;
  /** Deployment ID if available */
  deploymentId?: string;
  /** Additional deployment metadata */
  metadata?: Record<string, unknown>;
}

/**
 * Abstract base class for platform-specific deployers.
 *
 * Subclasses must implement the abstract methods to provide
 * platform-specific deployment logic.
 *
 * @example
 * ```ts
 * class MyDeployer extends BaseDeployer {
 *   readonly platform = 'my-platform';
 *   readonly displayName = 'My Platform';
 *   readonly requiresAuth = true;
 *
 *   protected async executeDeployment(options, context) {
 *     // Platform-specific deployment logic
 *   }
 * }
 * ```
 */
export abstract class BaseDeployer {
  /**
   * Platform identifier.
   */
  abstract readonly platform: Platform;

  /**
   * Human-readable platform name for display.
   */
  abstract readonly displayName: string;

  /**
   * Whether this platform requires authentication.
   */
  abstract readonly requiresAuth: boolean;

  /**
   * Deploy to this platform.
   *
   * This method handles common concerns like authentication checks
   * and error handling, then delegates to the platform-specific
   * implementation.
   *
   * @param options - Deployment options
   * @param context - Deployment context with spinner, auth, etc.
   * @returns Deployment result
   */
  async deploy(options: DeployOptions, context: DeployContext): Promise<DeployResult> {
    const { spinner } = context;

    try {
      // Check authentication if required
      if (this.requiresAuth && !context.isAuthenticated) {
        throw new DeploymentError(
          `Authentication required for ${this.displayName}. Run: openflare login`,
          this.platform
        );
      }

      // Handle dry run
      if (options.dryRun) {
        return this.handleDryRun(options, context);
      }

      // Execute platform-specific deployment
      spinner.text = `Deploying to ${this.displayName}...`;
      return await this.executeDeployment(options, context);
    } catch (error) {
      if (error instanceof DeploymentError) {
        throw error;
      }
      throw new DeploymentError(
        `Deployment to ${this.displayName} failed: ${error instanceof Error ? error.message : String(error)}`,
        this.platform,
        error instanceof Error ? error : undefined
      );
    }
  }

  /**
   * Handle dry run mode - show what would be deployed.
   *
   * @param options - Deployment options
   * @param context - Deployment context
   * @returns Dry run result
   */
  protected handleDryRun(options: DeployOptions, context: DeployContext): DeployResult {
    context.spinner.info('Dry run - showing what would be deployed:');
    console.log(`  Platform: ${options.platform}`);
    console.log(`  Environment: ${options.env}`);
    console.log(`  Token: ${context.token ? 'configured' : 'not configured'}`);
    return { success: true };
  }

  /**
   * Execute the platform-specific deployment.
   *
   * Subclasses must implement this method with their deployment logic.
   *
   * @param options - Deployment options
   * @param context - Deployment context
   * @returns Deployment result
   */
  protected abstract executeDeployment(
    options: DeployOptions,
    context: DeployContext
  ): Promise<DeployResult>;
}
