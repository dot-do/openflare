import type { Context } from 'hono';
import type { ApiToken, Permission } from '../types';
/**
 * Result of an authentication attempt
 */
export interface AuthResult {
    /** Whether authentication was successful */
    success: boolean;
    /** The authenticated user info (if successful) */
    user?: AuthenticatedUser;
    /** Error information (if failed) */
    error?: AuthError;
}
/**
 * Authenticated user information
 */
export interface AuthenticatedUser {
    /** User identifier */
    id: string;
    /** Account IDs the user has access to */
    accountIds: string[];
    /** Permissions granted to the user */
    permissions: Permission[];
    /** Token ID if authenticated via token */
    tokenId?: string;
    /** Email if authenticated via API key */
    email?: string;
}
/**
 * Authentication error details
 */
export interface AuthError {
    /** Error code */
    code: number;
    /** Human-readable error message */
    message: string;
}
/**
 * Authentication strategy interface
 *
 * Implement this interface to create custom authentication strategies
 *
 * @example
 * ```typescript
 * class JwtAuthStrategy implements AuthStrategy {
 *   name = 'jwt';
 *
 *   canHandle(c: Context): boolean {
 *     const header = c.req.header('Authorization');
 *     return header?.startsWith('Bearer ') && header.includes('.');
 *   }
 *
 *   async authenticate(c: Context): Promise<AuthResult> {
 *     // Verify JWT token
 *   }
 * }
 * ```
 */
export interface AuthStrategy {
    /** Unique name for this strategy */
    readonly name: string;
    /**
     * Determines if this strategy can handle the given request
     *
     * @param c - Hono request context
     * @returns True if this strategy should be used
     */
    canHandle(c: Context): boolean;
    /**
     * Performs authentication for the request
     *
     * @param c - Hono request context
     * @returns Authentication result
     */
    authenticate(c: Context): Promise<AuthResult>;
}
/**
 * Options for configuring the authentication middleware
 */
export interface AuthMiddlewareOptions {
    /** Authentication strategies to use (in priority order) */
    strategies?: AuthStrategy[];
    /** Paths that don't require authentication */
    publicPaths?: string[];
    /** Custom token verification function (legacy) */
    verifyToken?: (token: string) => Promise<ApiToken | null>;
    /** Token store type (legacy) */
    tokenStore?: 'memory' | 'external';
    /**
     * Hook called before authentication
     *
     * @param c - Hono request context
     * @returns False to skip authentication (treat as public)
     */
    onBeforeAuth?: (c: Context) => boolean | Promise<boolean>;
    /**
     * Hook called after successful authentication
     *
     * @param c - Hono request context
     * @param user - Authenticated user info
     */
    onAfterAuth?: (c: Context, user: AuthenticatedUser) => void | Promise<void>;
    /**
     * Hook called on authentication failure
     *
     * @param c - Hono request context
     * @param error - Authentication error
     */
    onAuthFailure?: (c: Context, error: AuthError) => void | Promise<void>;
}
/**
 * Permission check options
 */
export interface PermissionCheckOptions {
    /** Resource being accessed */
    resource: string;
    /** Action being performed */
    action: string;
    /** Account ID being accessed (optional) */
    accountId?: string;
}
//# sourceMappingURL=types.d.ts.map