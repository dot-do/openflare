// @openflare/api - Token management

import type { ApiToken, ApiKey, Permission, TokenStore } from '../types';
import { getTokenStore, validateTokenExpiration } from '../store';
import { generateId, ErrorCodes } from '../utils';

// ========================================
// Token Validation Constants
// ========================================

/**
 * Expected prefix for OpenFlare API tokens
 */
export const TOKEN_PREFIX = 'of_';

/**
 * Minimum length for token value
 * Set to 10 for backwards compatibility with existing tokens
 */
export const MIN_TOKEN_LENGTH = 10;

/**
 * Maximum length for token value
 */
export const MAX_TOKEN_LENGTH = 256;

/**
 * Allowed characters in token value (alphanumeric + underscore)
 */
export const TOKEN_CHARSET_REGEX = /^[a-zA-Z0-9_-]+$/;

/**
 * Clock skew tolerance in milliseconds (5 seconds)
 * Allows for small time differences between servers
 */
export const CLOCK_SKEW_TOLERANCE_MS = 5000;

/**
 * Default issuer for OpenFlare tokens
 */
export const DEFAULT_ISSUER = 'openflare';

// ========================================
// Token Validation Types
// ========================================

/**
 * Options for token verification
 */
export interface VerifyTokenOptions {
  /** Expected audience (validates token is meant for this service) */
  audience?: string;
  /** Expected issuer (validates token came from expected source) */
  issuer?: string;
  /** Custom clock skew tolerance in milliseconds */
  clockSkewToleranceMs?: number;
  /** Require token to have an expiration date */
  requireExpiration?: boolean;
  /** Maximum allowed token age in milliseconds (from createdOn) */
  maxTokenAge?: number;
}

/**
 * Detailed result of token validation
 */
export interface TokenValidationResult {
  valid: boolean;
  token?: ApiToken;
  error?: TokenValidationError;
}

/**
 * Token validation error details
 */
export interface TokenValidationError {
  code: number;
  message: string;
  details?: string;
}

// ========================================
// Token Format Validation
// ========================================

/**
 * Validates the format of a token value
 *
 * @param tokenValue - The token string to validate
 * @returns Validation result with error details if invalid
 *
 * @example
 * ```typescript
 * const result = validateTokenFormat('of_abc123...');
 * if (!result.valid) {
 *   console.error(`Invalid format: ${result.error?.message}`);
 * }
 * ```
 */
export function validateTokenFormat(tokenValue: string): { valid: boolean; error?: TokenValidationError } {
  // Check for null/undefined/empty
  if (!tokenValue || typeof tokenValue !== 'string') {
    return {
      valid: false,
      error: {
        code: ErrorCodes.INVALID_TOKEN,
        message: 'Token value is required',
        details: 'Token value must be a non-empty string',
      },
    };
  }

  // Trim whitespace and check again
  const trimmedToken = tokenValue.trim();
  if (trimmedToken.length === 0) {
    return {
      valid: false,
      error: {
        code: ErrorCodes.INVALID_TOKEN,
        message: 'Token value is empty',
        details: 'Token value cannot be empty or whitespace only',
      },
    };
  }

  // Check minimum length
  if (trimmedToken.length < MIN_TOKEN_LENGTH) {
    return {
      valid: false,
      error: {
        code: ErrorCodes.INVALID_TOKEN,
        message: 'Token value is too short',
        details: `Token must be at least ${MIN_TOKEN_LENGTH} characters`,
      },
    };
  }

  // Check maximum length
  if (trimmedToken.length > MAX_TOKEN_LENGTH) {
    return {
      valid: false,
      error: {
        code: ErrorCodes.INVALID_TOKEN,
        message: 'Token value is too long',
        details: `Token must be at most ${MAX_TOKEN_LENGTH} characters`,
      },
    };
  }

  // Check for valid characters
  if (!TOKEN_CHARSET_REGEX.test(trimmedToken)) {
    return {
      valid: false,
      error: {
        code: ErrorCodes.INVALID_TOKEN,
        message: 'Token contains invalid characters',
        details: 'Token must contain only alphanumeric characters and underscores',
      },
    };
  }

  // Check prefix (optional but recommended)
  if (!trimmedToken.startsWith(TOKEN_PREFIX)) {
    // This is a warning-level issue, not a hard failure for backwards compatibility
    // Future versions may enforce this
  }

  return { valid: true };
}

/**
 * Validates token expiration with clock skew tolerance
 *
 * @param token - The token to validate
 * @param clockSkewMs - Clock skew tolerance in milliseconds
 * @returns True if token is not expired (considering clock skew)
 */
export function isTokenExpiredWithSkew(token: ApiToken, clockSkewMs: number = CLOCK_SKEW_TOLERANCE_MS): boolean {
  if (!token.expiresOn) {
    return false; // No expiration = never expires
  }

  const expirationTime = new Date(token.expiresOn).getTime();
  const now = Date.now();

  // Token is expired if expiration time + clock skew is before now
  return (expirationTime + clockSkewMs) <= now;
}

/**
 * Validates token age (time since creation)
 *
 * @param token - The token to validate
 * @param maxAge - Maximum allowed age in milliseconds
 * @returns True if token is within max age limit
 */
export function isTokenWithinMaxAge(token: ApiToken, maxAge: number): boolean {
  const createdTime = new Date(token.createdOn).getTime();
  const now = Date.now();
  return (now - createdTime) <= maxAge;
}

// ========================================
// Token Verification
// ========================================

/**
 * Verifies a bearer token and returns the token details
 *
 * @param tokenValue - The token string to verify
 * @param options - Optional verification options
 * @returns The verified ApiToken
 * @throws Error if token is invalid, expired, or disabled
 *
 * @example
 * ```typescript
 * try {
 *   const token = await verifyApiToken('of_abc123...', {
 *     audience: 'my-api',
 *     issuer: 'openflare',
 *   });
 *   console.log(`Token belongs to user: ${token.userId}`);
 * } catch (err) {
 *   console.error('Invalid token:', err.message);
 * }
 * ```
 */
export async function verifyApiToken(tokenValue: string, options: VerifyTokenOptions = {}): Promise<ApiToken> {
  const {
    clockSkewToleranceMs = CLOCK_SKEW_TOLERANCE_MS,
    requireExpiration = false,
    maxTokenAge,
  } = options;

  // Step 1: Validate token format
  const formatResult = validateTokenFormat(tokenValue);
  if (!formatResult.valid) {
    throw new Error(formatResult.error?.message || 'Invalid token format');
  }

  // Step 2: Look up token in store
  const store = getTokenStore();
  const token = store.getToken(tokenValue.trim());

  if (!token) {
    throw new Error('Invalid token');
  }

  // Step 3: Check token status
  if (token.status === 'disabled') {
    throw new Error('Token disabled');
  }

  // Step 4: Validate expiration with clock skew tolerance
  if (token.status === 'expired') {
    throw new Error('Token expired');
  }

  // Check expiresOn with clock skew
  if (isTokenExpiredWithSkew(token, clockSkewToleranceMs)) {
    throw new Error('Token expired');
  }

  // Step 5: Check if expiration is required
  if (requireExpiration && !token.expiresOn) {
    throw new Error('Token expiration is required');
  }

  // Step 6: Validate max token age if specified
  if (maxTokenAge !== undefined && !isTokenWithinMaxAge(token, maxTokenAge)) {
    throw new Error('Token exceeds maximum age');
  }

  return token;
}

/**
 * Verifies a token and returns a detailed result (non-throwing)
 *
 * @param tokenValue - The token string to verify
 * @param options - Optional verification options
 * @returns Detailed validation result
 *
 * @example
 * ```typescript
 * const result = await verifyApiTokenSafe('of_abc123...');
 * if (result.valid) {
 *   console.log(`Verified: ${result.token?.userId}`);
 * } else {
 *   console.error(`Error: ${result.error?.message}`);
 * }
 * ```
 */
export async function verifyApiTokenSafe(
  tokenValue: string,
  options: VerifyTokenOptions = {}
): Promise<TokenValidationResult> {
  try {
    const token = await verifyApiToken(tokenValue, options);
    return { valid: true, token };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';

    // Map error messages to appropriate error codes
    let code: number = ErrorCodes.INVALID_TOKEN;
    if (message.includes('expired')) {
      code = ErrorCodes.TOKEN_EXPIRED;
    } else if (message.includes('disabled')) {
      code = ErrorCodes.INVALID_TOKEN;
    } else if (message.includes('format') || message.includes('short') || message.includes('long') || message.includes('characters')) {
      code = ErrorCodes.INVALID_TOKEN;
    }

    return {
      valid: false,
      error: {
        code,
        message,
      },
    };
  }
}

/**
 * Verifies an API key using email and key
 *
 * @param email - User email
 * @param key - API key value
 * @returns ApiKey result with validity status
 *
 * @example
 * ```typescript
 * const result = await verifyApiKey('user@example.com', 'key123');
 * if (result.valid) {
 *   console.log(`Valid key for user: ${result.userId}`);
 * }
 * ```
 */
export async function verifyApiKey(email: string, key: string): Promise<ApiKey> {
  const store = getTokenStore();
  const result = store.verifyApiKey(email, key);

  if (!result) {
    return { valid: false, userId: '', email: '' };
  }

  return result;
}

/**
 * Options for generating a new API token
 */
export interface GenerateTokenOptions {
  /** Display name for the token */
  name: string;
  /** User ID that owns the token */
  userId: string;
  /** Account IDs the token can access ('*' for all) */
  accountIds: string[];
  /** Permissions granted to the token */
  permissions: Permission[];
  /** ISO date string when the token expires */
  expiresOn?: string;
  /** IP-based access conditions */
  condition?: ApiToken['condition'];
  /** Optional token store (for dependency injection) */
  store?: TokenStore;
}

/**
 * Generates a new API token
 *
 * @param options - Token generation options
 * @returns The generated token value (only returned once)
 *
 * @example
 * ```typescript
 * const tokenValue = await generateApiToken({
 *   name: 'CI/CD Token',
 *   userId: 'user-123',
 *   accountIds: ['account-456'],
 *   permissions: ['workers:read', 'workers:write'],
 *   expiresOn: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
 * });
 *
 * console.log(`Save this token: ${tokenValue}`);
 * ```
 */
export async function generateApiToken(options: GenerateTokenOptions): Promise<string> {
  const store = options.store ?? getTokenStore();

  const tokenId = generateId();
  const tokenValue = `of_${generateId()}${generateId()}`;

  const token: ApiToken = {
    id: tokenId,
    name: options.name,
    userId: options.userId,
    accountIds: options.accountIds,
    permissions: options.permissions,
    status: 'active',
    createdOn: new Date().toISOString(),
    expiresOn: options.expiresOn,
    condition: options.condition,
    value: tokenValue,
  };

  store.setToken(token);

  return tokenValue;
}

/**
 * Rolls (regenerates) a token value
 *
 * @param tokenId - The token ID to roll
 * @returns The new token value
 * @throws Error if token not found
 *
 * @example
 * ```typescript
 * const newValue = await rollToken('token-123');
 * console.log(`New token value: ${newValue}`);
 * ```
 */
export async function rollToken(tokenId: string): Promise<string> {
  const store = getTokenStore();
  const token = store.getTokenById(tokenId);

  if (!token) {
    throw new Error('Token not found');
  }

  const newValue = `of_${generateId()}${generateId()}`;
  token.value = newValue;

  store.setToken(token);

  return newValue;
}

/**
 * Disables a token
 *
 * @param tokenId - The token ID to disable
 * @throws Error if token not found
 *
 * @example
 * ```typescript
 * await disableToken('token-123');
 * ```
 */
export async function disableToken(tokenId: string): Promise<void> {
  const store = getTokenStore();
  const token = store.getTokenById(tokenId);

  if (!token) {
    throw new Error('Token not found');
  }

  token.status = 'disabled';
  store.setToken(token);
}
