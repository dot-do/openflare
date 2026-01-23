import type { ApiToken, ApiKey, Permission, TokenStore } from '../types';
/**
 * Expected prefix for OpenFlare API tokens
 */
export declare const TOKEN_PREFIX = "of_";
/**
 * Minimum length for token value
 * Set to 10 for backwards compatibility with existing tokens
 */
export declare const MIN_TOKEN_LENGTH = 10;
/**
 * Maximum length for token value
 */
export declare const MAX_TOKEN_LENGTH = 256;
/**
 * Allowed characters in token value (alphanumeric + underscore)
 */
export declare const TOKEN_CHARSET_REGEX: RegExp;
/**
 * Clock skew tolerance in milliseconds (5 seconds)
 * Allows for small time differences between servers
 */
export declare const CLOCK_SKEW_TOLERANCE_MS = 5000;
/**
 * Default issuer for OpenFlare tokens
 */
export declare const DEFAULT_ISSUER = "openflare";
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
export declare function validateTokenFormat(tokenValue: string): {
    valid: boolean;
    error?: TokenValidationError;
};
/**
 * Validates token expiration with clock skew tolerance
 *
 * @param token - The token to validate
 * @param clockSkewMs - Clock skew tolerance in milliseconds
 * @returns True if token is not expired (considering clock skew)
 */
export declare function isTokenExpiredWithSkew(token: ApiToken, clockSkewMs?: number): boolean;
/**
 * Validates token age (time since creation)
 *
 * @param token - The token to validate
 * @param maxAge - Maximum allowed age in milliseconds
 * @returns True if token is within max age limit
 */
export declare function isTokenWithinMaxAge(token: ApiToken, maxAge: number): boolean;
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
export declare function verifyApiToken(tokenValue: string, options?: VerifyTokenOptions): Promise<ApiToken>;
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
export declare function verifyApiTokenSafe(tokenValue: string, options?: VerifyTokenOptions): Promise<TokenValidationResult>;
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
export declare function verifyApiKey(email: string, key: string): Promise<ApiKey>;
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
export declare function generateApiToken(options: GenerateTokenOptions): Promise<string>;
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
export declare function rollToken(tokenId: string): Promise<string>;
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
export declare function disableToken(tokenId: string): Promise<void>;
//# sourceMappingURL=token.d.ts.map