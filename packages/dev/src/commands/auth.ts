/**
 * Authentication commands for the OpenFlare CLI.
 *
 * Handles OAuth-based authentication with the OpenFlare platform,
 * including login, logout, and token management.
 *
 * @module commands/auth
 */

import Conf from 'conf';
import ora from 'ora';
import open from 'open';
import { createServer, type Server, type IncomingMessage, type ServerResponse } from 'http';
import { AuthenticationError } from '../utils/errors.js';

/**
 * Authentication configuration stored locally.
 */
interface AuthConfig {
  /** JWT token for API authentication */
  jwt?: string;
  /** Refresh token for obtaining new access tokens */
  refreshToken?: string;
  /** Token expiration timestamp in milliseconds */
  expiresAt?: number;
}

/**
 * Response from the token exchange endpoint.
 */
interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  token_type: string;
  expires_in: number;
  scope?: string;
}

/**
 * OAuth provider configuration.
 */
export interface OAuthProviderConfig {
  /** Authorization endpoint URL */
  authorizationUrl: string;
  /** Token exchange endpoint URL */
  tokenUrl: string;
  /** Client ID for the OAuth application */
  clientId: string;
  /** Client secret (optional, for confidential clients) */
  clientSecret?: string;
  /** Scopes to request */
  scope: string;
  /** Redirect URI for the OAuth callback */
  redirectUri: string;
  /** Audience parameter (for Auth0-like providers) */
  audience?: string;
}

/**
 * OAuth authorization domain.
 * Can be overridden via OPENFLARE_AUTH_DOMAIN environment variable.
 */
const AUTH_DOMAIN = process.env['OPENFLARE_AUTH_DOMAIN'] || process.env['WORKOS_AUTH_DOMAIN'] || 'https://auth.openflare.dev';

/**
 * Default OAuth provider configuration.
 * Supports WorkOS, Auth0, or custom OAuth providers.
 */
const DEFAULT_OAUTH_CONFIG: OAuthProviderConfig = {
  authorizationUrl: `${AUTH_DOMAIN}/authorize`,
  tokenUrl: `${AUTH_DOMAIN}/oauth/token`,
  clientId: process.env['OPENFLARE_CLIENT_ID'] || 'openflare-cli',
  clientSecret: process.env['OPENFLARE_CLIENT_SECRET'],
  scope: process.env['OPENFLARE_AUTH_SCOPE'] || 'openid profile storage',
  redirectUri: 'http://localhost:9876/callback',
  audience: process.env['OPENFLARE_AUTH_AUDIENCE'],
};

/**
 * OAuth client configuration (legacy, for backward compatibility).
 */
const OAUTH_CONFIG = {
  clientId: DEFAULT_OAUTH_CONFIG.clientId,
  redirectUri: DEFAULT_OAUTH_CONFIG.redirectUri,
  responseType: 'code',
  scope: DEFAULT_OAUTH_CONFIG.scope,
} as const;

/** Local server port for OAuth callback */
const CALLBACK_PORT = parseInt(process.env['OPENFLARE_CALLBACK_PORT'] || '9876', 10);

/** Timeout for OAuth flow in milliseconds (default: 5 minutes) */
const OAUTH_TIMEOUT_MS = parseInt(process.env['OPENFLARE_AUTH_TIMEOUT'] || '300000', 10);

// --- Config Store Management ---

/**
 * Create a new authentication config store.
 * @internal
 */
export const createAuthConfig = () => new Conf<AuthConfig>({
  projectName: 'openflare',
});

/** Singleton config store instance */
let configStore: ReturnType<typeof createAuthConfig> | null = null;

/**
 * Get the authentication config store.
 * Creates the store on first access.
 * @internal
 */
export function getConfigStore(): ReturnType<typeof createAuthConfig> {
  if (!configStore) {
    configStore = createAuthConfig();
  }
  return configStore;
}

/**
 * Set a custom config store (for testing).
 * @param store - The store to use
 * @internal
 */
export function setConfigStore(store: ReturnType<typeof createAuthConfig>): void {
  configStore = store;
}

/**
 * Reset the config store to allow fresh creation.
 * Useful for testing.
 * @internal
 */
export function resetConfigStore(): void {
  configStore = null;
}

// --- OAuth Helper Functions ---

/**
 * Generate a cryptographically secure random state token for CSRF protection.
 * @returns A random UUID string
 */
export function generateStateToken(): string {
  return crypto.randomUUID();
}

/**
 * Build the OAuth authorization URL with all required parameters.
 * @param state - CSRF state token
 * @param config - OAuth provider configuration
 * @returns The complete authorization URL
 */
export function buildAuthorizationUrl(state: string, config: OAuthProviderConfig = DEFAULT_OAUTH_CONFIG): string {
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: 'code',
    state,
    scope: config.scope,
  });

  // Add audience if configured (for Auth0-like providers)
  if (config.audience) {
    params.set('audience', config.audience);
  }

  return `${config.authorizationUrl}?${params.toString()}`;
}

/**
 * Parse the callback URL and extract the authorization code and state.
 * @param url - The callback URL
 * @returns Object with code and state, or error message
 */
export function parseCallbackUrl(url: string): { code?: string; state?: string; error?: string; errorDescription?: string } {
  const urlObj = new URL(url, 'http://localhost');
  const code = urlObj.searchParams.get('code');
  const state = urlObj.searchParams.get('state');
  const error = urlObj.searchParams.get('error');
  const errorDescription = urlObj.searchParams.get('error_description');

  const result: { code?: string; state?: string; error?: string; errorDescription?: string } = {};
  if (code) result.code = code;
  if (state) result.state = state;
  if (error) result.error = error;
  if (errorDescription) result.errorDescription = errorDescription;

  return result;
}

/**
 * Exchange the authorization code for tokens.
 * @param code - The authorization code from the callback
 * @param config - OAuth provider configuration
 * @returns Token response with access_token and optional refresh_token
 */
export async function exchangeCodeForToken(code: string, config: OAuthProviderConfig = DEFAULT_OAUTH_CONFIG): Promise<TokenResponse> {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: config.redirectUri,
    client_id: config.clientId,
  });

  // Add client secret if available (for confidential clients)
  if (config.clientSecret) {
    body.set('client_secret', config.clientSecret);
  }

  const response = await fetch(config.tokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Accept': 'application/json',
    },
    body: body.toString(),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({})) as { error?: string; error_description?: string };
    throw new AuthenticationError(
      `Token exchange failed: ${errorData.error_description || errorData.error || response.statusText}`
    );
  }

  return response.json() as Promise<TokenResponse>;
}

/**
 * Refresh the access token using a refresh token.
 * @param refreshToken - The refresh token
 * @param config - OAuth provider configuration
 * @returns New token response
 */
export async function refreshAccessToken(refreshToken: string, config: OAuthProviderConfig = DEFAULT_OAUTH_CONFIG): Promise<TokenResponse> {
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: config.clientId,
  });

  // Add client secret if available
  if (config.clientSecret) {
    body.set('client_secret', config.clientSecret);
  }

  const response = await fetch(config.tokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Accept': 'application/json',
    },
    body: body.toString(),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({})) as { error?: string; error_description?: string };
    throw new AuthenticationError(
      `Token refresh failed: ${errorData.error_description || errorData.error || response.statusText}`
    );
  }

  return response.json() as Promise<TokenResponse>;
}

/**
 * Store the tokens securely in the config store.
 * @param tokenResponse - The token response from the OAuth server
 */
export function storeTokens(tokenResponse: TokenResponse): void {
  const store = getConfigStore();
  store.set('jwt', tokenResponse.access_token);

  if (tokenResponse.refresh_token) {
    store.set('refreshToken', tokenResponse.refresh_token);
  }

  // Calculate expiration time (expires_in is in seconds)
  const expiresAt = Date.now() + (tokenResponse.expires_in * 1000);
  store.set('expiresAt', expiresAt);
}

/**
 * Generate the HTML response for a successful authentication.
 */
function getSuccessHtml(): string {
  return `<!DOCTYPE html>
<html>
<head>
  <title>Authentication Successful</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); }
    .container { text-align: center; padding: 40px; background: white; border-radius: 12px; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1); max-width: 400px; }
    h1 { color: #333; margin-bottom: 16px; }
    p { color: #666; margin-bottom: 8px; }
    .checkmark { font-size: 48px; margin-bottom: 16px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="checkmark">&#10003;</div>
    <h1>Authentication Successful!</h1>
    <p>You can close this window and return to your terminal.</p>
    <p><small>This window will close automatically in a few seconds.</small></p>
  </div>
  <script>setTimeout(() => window.close(), 3000);</script>
</body>
</html>`;
}

/**
 * Generate the HTML response for a failed authentication.
 */
function getErrorHtml(error: string): string {
  return `<!DOCTYPE html>
<html>
<head>
  <title>Authentication Failed</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; background: linear-gradient(135deg, #e74c3c 0%, #c0392b 100%); }
    .container { text-align: center; padding: 40px; background: white; border-radius: 12px; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1); max-width: 400px; }
    h1 { color: #333; margin-bottom: 16px; }
    p { color: #666; margin-bottom: 8px; }
    .error-icon { font-size: 48px; margin-bottom: 16px; }
    .error-message { color: #e74c3c; background: #ffeaea; padding: 12px; border-radius: 6px; margin-top: 16px; word-break: break-word; }
  </style>
</head>
<body>
  <div class="container">
    <div class="error-icon">&#10007;</div>
    <h1>Authentication Failed</h1>
    <p>Please return to your terminal and try again.</p>
    <div class="error-message">${error}</div>
  </div>
</body>
</html>`;
}

/**
 * Start a local HTTP server to receive the OAuth callback.
 * @param expectedState - The state token to validate against
 * @param config - OAuth provider configuration
 * @returns Promise that resolves with the authorization code
 */
export function startCallbackServer(expectedState: string, config: OAuthProviderConfig = DEFAULT_OAUTH_CONFIG): Promise<string> {
  return new Promise((resolve, reject) => {
    let server: Server | null = null;
    let timeoutId: NodeJS.Timeout | null = null;

    const cleanup = () => {
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      if (server) {
        server.close();
        server = null;
      }
    };

    // Set up timeout
    timeoutId = setTimeout(() => {
      cleanup();
      reject(new AuthenticationError('Authentication timed out. Please try again.'));
    }, OAUTH_TIMEOUT_MS);

    server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
      const url = req.url || '/';

      // Only handle the callback path
      if (!url.startsWith('/callback')) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }

      try {
        const { code, state, error, errorDescription } = parseCallbackUrl(url);

        // Handle OAuth error response
        if (error) {
          const errorMessage = errorDescription || error;
          res.writeHead(400, { 'Content-Type': 'text/html' });
          res.end(getErrorHtml(errorMessage));
          cleanup();
          reject(new AuthenticationError(`OAuth error: ${errorMessage}`));
          return;
        }

        // Validate state token
        if (!state || state !== expectedState) {
          res.writeHead(400, { 'Content-Type': 'text/html' });
          res.end(getErrorHtml('Invalid state parameter. Possible CSRF attack.'));
          cleanup();
          reject(new AuthenticationError('Invalid state parameter. Possible CSRF attack.'));
          return;
        }

        // Validate code
        if (!code) {
          res.writeHead(400, { 'Content-Type': 'text/html' });
          res.end(getErrorHtml('No authorization code received.'));
          cleanup();
          reject(new AuthenticationError('No authorization code received.'));
          return;
        }

        // Success response
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(getSuccessHtml());
        cleanup();
        resolve(code);
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Unknown error';
        res.writeHead(500, { 'Content-Type': 'text/html' });
        res.end(getErrorHtml(errorMessage));
        cleanup();
        reject(err);
      }
    });

    server.on('error', (err: Error) => {
      cleanup();
      if ((err as NodeJS.ErrnoException).code === 'EADDRINUSE') {
        reject(new AuthenticationError(`Port ${CALLBACK_PORT} is already in use. Please close other applications using this port.`));
      } else {
        reject(new AuthenticationError(`Failed to start callback server: ${err.message}`));
      }
    });

    server.listen(CALLBACK_PORT);
  });
}

// --- Public Commands ---

/**
 * Authenticate with OpenFlare via OAuth.
 *
 * Opens the user's browser to the OAuth authorization page and starts
 * a local server to receive the callback. After authentication, the
 * access token is securely stored.
 *
 * @param config - Optional OAuth provider configuration
 * @throws AuthenticationError if authentication fails
 *
 * @example
 * ```bash
 * openflare login
 * ```
 */
export async function login(config: OAuthProviderConfig = DEFAULT_OAUTH_CONFIG): Promise<void> {
  const spinner = ora('Starting authentication...').start();

  try {
    // Generate state for CSRF protection
    const state = generateStateToken();

    // Build OAuth authorization URL
    const authUrl = buildAuthorizationUrl(state, config);

    // Start the callback server before opening the browser
    spinner.text = 'Starting local callback server...';
    const codePromise = startCallbackServer(state, config);

    // Open browser
    spinner.text = 'Opening browser for authentication...';
    await open(authUrl);

    spinner.text = 'Waiting for authentication...';

    // Wait for the callback with the authorization code
    const code = await codePromise;

    // Exchange the code for tokens
    spinner.text = 'Exchanging code for access token...';
    const tokenResponse = await exchangeCodeForToken(code, config);

    // Store the tokens
    storeTokens(tokenResponse);

    spinner.succeed('Successfully authenticated!');
    console.log('\nYou are now logged in. Your session will expire in', Math.round(tokenResponse.expires_in / 3600), 'hours.');
  } catch (error) {
    spinner.fail('Authentication failed');
    throw error;
  }
}

/**
 * Clear stored authentication credentials.
 *
 * Removes the JWT token, refresh token, and expiration from local storage.
 *
 * @example
 * ```bash
 * openflare logout
 * ```
 */
export async function logout(): Promise<void> {
  const store = getConfigStore();
  store.delete('jwt');
  store.delete('refreshToken');
  store.delete('expiresAt');
  console.log('Logged out successfully');
}

/**
 * Print the current JWT token.
 *
 * Useful for debugging or copying the token for use elsewhere.
 * Exits with error if not logged in or token is expired.
 *
 * @example
 * ```bash
 * openflare token
 * # Outputs: eyJhbGciOiJSUzI1NiIs...
 * ```
 */
export async function token(): Promise<void> {
  const store = getConfigStore();
  const jwt = store.get('jwt');

  if (!jwt) {
    console.error('Not logged in. Run: openflare login');
    process.exit(1);
  }

  // Check expiration
  const expiresAt = store.get('expiresAt');
  if (expiresAt && Date.now() > expiresAt) {
    console.error('Token expired. Run: openflare login');
    process.exit(1);
  }

  console.log(jwt);
}

/**
 * Get the stored JWT token for internal use.
 *
 * Returns null if no token is stored or if the token is expired.
 * This function does not throw errors.
 *
 * @returns The JWT token or null if not available/expired
 *
 * @example
 * ```ts
 * const token = getStoredToken();
 * if (token) {
 *   // User is authenticated
 * }
 * ```
 */
export function getStoredToken(): string | null {
  const store = getConfigStore();
  const jwt = store.get('jwt');
  const expiresAt = store.get('expiresAt');

  if (!jwt) return null;
  if (expiresAt && Date.now() > expiresAt) return null;

  return jwt;
}

/**
 * Get the stored refresh token.
 *
 * @returns The refresh token or null if not available
 */
export function getStoredRefreshToken(): string | null {
  const store = getConfigStore();
  return store.get('refreshToken') || null;
}

/**
 * Check if the current token is expired or will expire soon.
 *
 * @param bufferMs - Buffer time in milliseconds before actual expiration (default: 5 minutes)
 * @returns True if token is expired or will expire within the buffer time
 */
export function isTokenExpired(bufferMs: number = 5 * 60 * 1000): boolean {
  const store = getConfigStore();
  const expiresAt = store.get('expiresAt');

  if (!expiresAt) return true;
  return Date.now() + bufferMs > expiresAt;
}

/**
 * Ensure a valid access token is available, refreshing if necessary.
 *
 * If the current token is expired or about to expire, this function
 * will attempt to use the refresh token to obtain a new access token.
 *
 * @param config - OAuth provider configuration
 * @returns The valid access token
 * @throws AuthenticationError if no valid token is available and refresh fails
 *
 * @example
 * ```ts
 * const token = await ensureValidToken();
 * // Use token for API requests
 * ```
 */
export async function ensureValidToken(config: OAuthProviderConfig = DEFAULT_OAUTH_CONFIG): Promise<string> {
  const currentToken = getStoredToken();

  // If token is still valid (with buffer), return it
  if (currentToken && !isTokenExpired()) {
    return currentToken;
  }

  // Try to refresh the token
  const refreshToken = getStoredRefreshToken();
  if (!refreshToken) {
    throw new AuthenticationError('No valid token available. Please run: openflare login');
  }

  try {
    const tokenResponse = await refreshAccessToken(refreshToken, config);
    storeTokens(tokenResponse);
    return tokenResponse.access_token;
  } catch (error) {
    // If refresh fails, clear stored tokens and require re-login
    const store = getConfigStore();
    store.delete('jwt');
    store.delete('refreshToken');
    store.delete('expiresAt');
    throw new AuthenticationError('Session expired. Please run: openflare login');
  }
}

/**
 * Get the OAuth provider configuration.
 * This allows external code to access or customize the OAuth settings.
 *
 * @returns The current OAuth provider configuration
 */
export function getOAuthConfig(): OAuthProviderConfig {
  return { ...DEFAULT_OAUTH_CONFIG };
}
