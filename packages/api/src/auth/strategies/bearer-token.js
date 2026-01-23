// @openflare/api - Bearer token authentication strategy
import { getTokenStoreFromContext } from '../../store';
import { ErrorCodes } from '../../utils';
import { validateTokenFormat, isTokenExpiredWithSkew, CLOCK_SKEW_TOLERANCE_MS, } from '../token';
/**
 * Bearer token authentication strategy
 *
 * Authenticates requests using Bearer tokens in the Authorization header.
 * Compatible with Cloudflare API tokens.
 *
 * Features:
 * - Token format validation (length, character set)
 * - Expiration checks with clock skew tolerance
 * - Configurable validation options
 *
 * Rate Limiting Considerations:
 * -----------------------------
 * When implementing rate limiting for Bearer token authentication, consider:
 *
 * 1. Per-Token Rate Limits: Each token should have independent rate limit
 *    tracking. Default: 1200 requests/5 minutes per token (Cloudflare standard).
 *
 * 2. Token-Specific Limits: Tokens can be created with custom rate limits
 *    based on the associated permissions or subscription tier.
 *
 * 3. Burst Handling: Allow short bursts above the average rate to accommodate
 *    legitimate batch operations while maintaining overall limits.
 *
 * 4. Token Rotation Impact: When tokens are rolled/rotated, rate limit
 *    counters should transfer to the new token value to prevent abuse.
 *
 * 5. Failed Token Tracking: Track invalid token attempts per IP address
 *    to detect and block token enumeration attacks.
 *
 * 6. Response Headers: Include X-RateLimit-Limit, X-RateLimit-Remaining,
 *    and X-RateLimit-Reset headers in responses for client awareness.
 *
 * 7. Graceful Degradation: When approaching limits, return 429 with
 *    Retry-After header instead of immediate hard failures.
 *
 * @example
 * ```typescript
 * const strategy = new BearerTokenStrategy();
 * // Or with custom verification:
 * const strategy = new BearerTokenStrategy({
 *   verifyToken: async (token) => await myTokenVerifier(token)
 * });
 * // Or with validation options:
 * const strategy = new BearerTokenStrategy({
 *   validationOptions: {
 *     clockSkewToleranceMs: 10000,
 *     requireExpiration: true,
 *   }
 * });
 * ```
 */
export class BearerTokenStrategy {
    name = 'bearer-token';
    verifyToken;
    validationOptions;
    constructor(options = {}) {
        this.verifyToken = options.verifyToken;
        this.validationOptions = options.validationOptions ?? {};
    }
    /**
     * Checks if the request has a Bearer token in the Authorization header
     */
    canHandle(c) {
        const authHeader = c.req.header('Authorization');
        return authHeader?.startsWith('Bearer ') ?? false;
    }
    /**
     * Authenticates the request using the Bearer token
     */
    async authenticate(c) {
        const authHeader = c.req.header('Authorization');
        const tokenValue = authHeader.slice(7).trim();
        // Step 1: Validate token format using centralized validation
        const formatResult = validateTokenFormat(tokenValue);
        if (!formatResult.valid) {
            return {
                success: false,
                error: {
                    code: formatResult.error?.code ?? ErrorCodes.INVALID_TOKEN,
                    message: formatResult.error?.message ?? 'Invalid token format',
                },
            };
        }
        // Step 2: Verify token using custom or default verifier
        let token = null;
        try {
            if (this.verifyToken) {
                token = await this.verifyToken(tokenValue);
            }
            else {
                token = await this.defaultVerifyToken(c, tokenValue);
            }
        }
        catch (err) {
            // Handle specific errors with appropriate codes
            if (err instanceof Error) {
                if (err.message.includes('expired')) {
                    return {
                        success: false,
                        error: {
                            code: ErrorCodes.TOKEN_EXPIRED,
                            message: 'API token has expired',
                        },
                    };
                }
                if (err.message.includes('disabled')) {
                    return {
                        success: false,
                        error: {
                            code: ErrorCodes.INVALID_TOKEN,
                            message: 'API token is disabled',
                        },
                    };
                }
                if (err.message.includes('maximum age')) {
                    return {
                        success: false,
                        error: {
                            code: ErrorCodes.TOKEN_EXPIRED,
                            message: 'API token exceeds maximum allowed age',
                        },
                    };
                }
                if (err.message.includes('expiration is required')) {
                    return {
                        success: false,
                        error: {
                            code: ErrorCodes.INVALID_TOKEN,
                            message: 'Token must have an expiration date',
                        },
                    };
                }
            }
            token = null;
        }
        // Step 3: Handle invalid token
        if (!token) {
            return {
                success: false,
                error: {
                    code: ErrorCodes.INVALID_TOKEN,
                    message: 'Invalid API token',
                },
            };
        }
        // Step 4: Check token status
        if (token.status === 'disabled') {
            return {
                success: false,
                error: {
                    code: ErrorCodes.INVALID_TOKEN,
                    message: 'API token is disabled',
                },
            };
        }
        // Step 5: Check expiration with clock skew tolerance
        const clockSkew = this.validationOptions.clockSkewToleranceMs ?? CLOCK_SKEW_TOLERANCE_MS;
        if (token.status === 'expired' || isTokenExpiredWithSkew(token, clockSkew)) {
            return {
                success: false,
                error: {
                    code: ErrorCodes.TOKEN_EXPIRED,
                    message: 'API token has expired',
                },
            };
        }
        // Step 6: Check if expiration is required
        if (this.validationOptions.requireExpiration && !token.expiresOn) {
            return {
                success: false,
                error: {
                    code: ErrorCodes.INVALID_TOKEN,
                    message: 'Token must have an expiration date',
                },
            };
        }
        return {
            success: true,
            user: {
                id: token.userId,
                accountIds: token.accountIds,
                permissions: token.permissions,
                tokenId: token.id,
            },
        };
    }
    /**
     * Default token verification using the token store
     */
    async defaultVerifyToken(c, tokenValue) {
        const store = getTokenStoreFromContext(c);
        const token = store.getToken(tokenValue);
        if (!token) {
            // Token not found via getToken - could be invalid or expired
            // Use getTokenRaw to check if it exists but is expired
            const rawToken = store.getTokenRaw?.(tokenValue);
            if (rawToken) {
                // Token exists but was filtered out - check why
                if (rawToken.status === 'disabled') {
                    throw new Error('Token disabled');
                }
                // Check expiration with clock skew tolerance
                const clockSkew = this.validationOptions.clockSkewToleranceMs ?? CLOCK_SKEW_TOLERANCE_MS;
                if (rawToken.status === 'expired' || isTokenExpiredWithSkew(rawToken, clockSkew)) {
                    throw new Error('Token expired');
                }
            }
            return null;
        }
        // Check status
        if (token.status === 'disabled') {
            throw new Error('Token disabled');
        }
        // Check expiration with clock skew tolerance
        const clockSkew = this.validationOptions.clockSkewToleranceMs ?? CLOCK_SKEW_TOLERANCE_MS;
        if (token.status === 'expired' || isTokenExpiredWithSkew(token, clockSkew)) {
            throw new Error('Token expired');
        }
        // Check if expiration is required
        if (this.validationOptions.requireExpiration && !token.expiresOn) {
            throw new Error('Token expiration is required');
        }
        return token;
    }
}
//# sourceMappingURL=bearer-token.js.map