/**
 * @openflare/dev - Programmatic deployment API for OpenFlare
 *
 * Provides a programmatic interface to the OpenFlare CLI for deploying to multiple platforms,
 * managing authentication, and creating snapshots.
 *
 * @example Basic deployment to Cloudflare
 * ```typescript
 * import { deploy } from '@openflare/dev';
 *
 * // Deploy to Cloudflare Workers
 * const result = await deploy({
 *   platform: 'cloudflare',
 *   env: 'production',
 *   projectDir: './my-app'
 * });
 *
 * if (result.success) {
 *   console.log('Deployed to:', result.url);
 * } else {
 *   console.error('Deployment failed:', result.error);
 * }
 * ```
 *
 * @example Multi-platform deployment
 * ```typescript
 * import { deploy, SUPPORTED_PLATFORMS } from '@openflare/dev';
 *
 * // Deploy to multiple platforms in parallel
 * const platforms = ['cloudflare', 'docker', 'kubernetes'] as const;
 *
 * const results = await Promise.all(
 *   platforms.map(platform =>
 *     deploy({
 *       platform,
 *       env: 'staging',
 *       projectDir: './my-app'
 *     })
 *   )
 * );
 *
 * results.forEach((result, i) => {
 *   console.log(`${platforms[i]}: ${result.success ? 'OK' : 'FAILED'}`);
 * });
 * ```
 *
 * @example Authentication with OAuth
 * ```typescript
 * import { login, logout, token, isTokenExpired } from '@openflare/dev';
 *
 * // Login to Cloudflare
 * await login({
 *   provider: 'cloudflare',
 *   interactive: true
 * });
 *
 * // Get current token
 * const currentToken = await token({ provider: 'cloudflare' });
 * console.log('Token:', currentToken);
 *
 * // Check if token is expired
 * const expired = await isTokenExpired('cloudflare');
 * if (expired) {
 *   console.log('Token has expired, re-authenticating...');
 *   await login({ provider: 'cloudflare', interactive: false });
 * }
 *
 * // Logout
 * await logout({ provider: 'cloudflare' });
 * ```
 *
 * @example Using deployers directly
 * ```typescript
 * import { getDeployer, isPlatformSupported } from '@openflare/dev';
 *
 * // Check if platform is supported
 * if (isPlatformSupported('kubernetes')) {
 *   // Get platform-specific deployer
 *   const deployer = getDeployer('kubernetes');
 *
 *   // Deploy with custom context
 *   const result = await deployer.deploy({
 *     platform: 'kubernetes',
 *     env: 'production',
 *     context: {
 *       namespace: 'openflare',
 *       replicas: 3,
 *       imageTag: 'v1.2.3'
 *     }
 *   });
 *
 *   console.log('Deployment result:', result);
 * }
 * ```
 *
 * @example Configuration management
 * ```typescript
 * import { config, resetConfigStore } from '@openflare/dev';
 *
 * // Set configuration
 * await config({
 *   action: 'set',
 *   key: 'default.platform',
 *   value: 'cloudflare'
 * });
 *
 * await config({
 *   action: 'set',
 *   key: 'cloudflare.accountId',
 *   value: 'my-account-id'
 * });
 *
 * // Get configuration
 * const platform = await config({
 *   action: 'get',
 *   key: 'default.platform'
 * });
 *
 * console.log('Default platform:', platform);
 *
 * // List all configuration
 * const allConfig = await config({ action: 'list' });
 * console.log('Config:', allConfig);
 *
 * // Delete configuration
 * await config({
 *   action: 'delete',
 *   key: 'cloudflare.accountId'
 * });
 *
 * // Reset all config (useful for testing)
 * await resetConfigStore();
 * ```
 *
 * @example Creating snapshots
 * ```typescript
 * import { snapshot } from '@openflare/dev';
 *
 * // Create snapshot of current deployment
 * const result = await snapshot({
 *   action: 'create',
 *   name: 'pre-migration-backup',
 *   platform: 'cloudflare',
 *   env: 'production'
 * });
 *
 * console.log('Snapshot created:', result.snapshotId);
 *
 * // List snapshots
 * const snapshots = await snapshot({
 *   action: 'list',
 *   platform: 'cloudflare'
 * });
 *
 * for (const snap of snapshots) {
 *   console.log(`${snap.name} - ${snap.createdAt}`);
 * }
 *
 * // Restore from snapshot
 * await snapshot({
 *   action: 'restore',
 *   snapshotId: result.snapshotId,
 *   platform: 'cloudflare',
 *   env: 'staging'
 * });
 * ```
 *
 * @example Error handling
 * ```typescript
 * import {
 *   deploy,
 *   DeploymentError,
 *   AuthenticationError,
 *   ConfigurationError,
 *   handleError
 * } from '@openflare/dev';
 *
 * try {
 *   await deploy({
 *     platform: 'cloudflare',
 *     env: 'production'
 *   });
 * } catch (error) {
 *   if (error instanceof AuthenticationError) {
 *     console.error('Authentication failed. Please run: openflare login');
 *   } else if (error instanceof ConfigurationError) {
 *     console.error('Invalid configuration:', error.message);
 *   } else if (error instanceof DeploymentError) {
 *     console.error('Deployment failed:', error.message);
 *     console.error('Platform:', error.platform);
 *   } else {
 *     // Handle unknown errors
 *     handleError(error);
 *   }
 * }
 * ```
 *
 * @example Custom OAuth flow
 * ```typescript
 * import {
 *   generateStateToken,
 *   buildAuthorizationUrl,
 *   exchangeCodeForToken,
 *   storeTokens,
 *   getOAuthConfig
 * } from '@openflare/dev';
 *
 * // Get OAuth configuration
 * const config = getOAuthConfig('cloudflare');
 *
 * // Generate state token for CSRF protection
 * const state = generateStateToken();
 *
 * // Build authorization URL
 * const authUrl = buildAuthorizationUrl(config, state);
 * console.log('Visit:', authUrl);
 *
 * // After user authorizes and you receive the callback...
 * const code = 'authorization-code-from-callback';
 *
 * // Exchange code for tokens
 * const tokens = await exchangeCodeForToken(config, code);
 *
 * // Store tokens securely
 * await storeTokens('cloudflare', tokens);
 *
 * console.log('Authentication successful!');
 * ```
 *
 * @module @openflare/dev
 */

// Authentication
export {
  login,
  logout,
  token,
  getStoredToken,
  getStoredRefreshToken,
  isTokenExpired,
  ensureValidToken,
  getOAuthConfig,
  resetConfigStore as resetAuthConfig,
  // OAuth helper functions
  generateStateToken,
  buildAuthorizationUrl,
  parseCallbackUrl,
  exchangeCodeForToken,
  refreshAccessToken,
  storeTokens,
  startCallbackServer,
  type OAuthProviderConfig,
} from './commands/auth.js';

// Deployment
export { deploy } from './commands/deploy.js';

// Configuration
export { config, resetConfigStore } from './commands/config.js';

// Snapshots
export { snapshot } from './commands/snapshot.js';

// Deployers
export {
  BaseDeployer,
  getDeployer,
  isPlatformSupported,
  SUPPORTED_PLATFORMS,
  type Platform,
  type DeployOptions,
  type DeployContext,
  type DeployResult,
} from './deployers/index.js';

// Errors
export {
  OpenFlareError,
  AuthenticationError,
  ConfigurationError,
  DeploymentError,
  NetworkError,
  ValidationError,
  handleError,
} from './utils/errors.js';

// Utilities
export { execPromise, execSafe } from './utils/exec.js';
