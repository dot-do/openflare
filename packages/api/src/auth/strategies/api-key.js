// @openflare/api - API Key authentication strategy
import { getTokenStoreFromContext } from '../../store';
import { ErrorCodes } from '../../utils';
/** Minimum length required for API keys */
const MIN_API_KEY_LENGTH = 10;
/** Regex pattern for validating API keys (alphanumeric and hyphens) */
const API_KEY_FORMAT_REGEX = /^[a-zA-Z0-9-]+$/;
/** Regex pattern for basic email format validation */
const EMAIL_FORMAT_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/**
 * Validates API key format and length
 *
 * @param apiKey - The API key to validate
 * @returns Validation result with error message if invalid
 */
function validateApiKey(apiKey) {
    // Check for empty or whitespace-only key
    const trimmedKey = apiKey.trim();
    if (!trimmedKey) {
        return { valid: false, error: 'API key is required and cannot be empty' };
    }
    // Check minimum length
    if (apiKey.length < MIN_API_KEY_LENGTH) {
        return { valid: false, error: `API key is too short. Minimum length is ${MIN_API_KEY_LENGTH} characters` };
    }
    // Check format (alphanumeric only)
    if (!API_KEY_FORMAT_REGEX.test(apiKey)) {
        return { valid: false, error: 'API key has invalid format. Only alphanumeric characters are allowed' };
    }
    return { valid: true };
}
/**
 * Validates email format
 *
 * @param email - The email to validate
 * @returns Validation result with error message if invalid
 */
function validateEmail(email) {
    // Check for empty email
    if (!email || !email.trim()) {
        return { valid: false, error: 'Email is required and cannot be empty' };
    }
    // Check email format
    if (!EMAIL_FORMAT_REGEX.test(email)) {
        return { valid: false, error: 'Invalid email format' };
    }
    return { valid: true };
}
/**
 * API Key authentication strategy
 *
 * Authenticates requests using X-Auth-Email and X-Auth-Key headers.
 * This is the legacy Cloudflare authentication method.
 *
 * Rate Limiting Considerations:
 * -----------------------------
 * When implementing rate limiting for API key authentication, consider:
 *
 * 1. Per-Key Rate Limits: Track request counts per API key to prevent abuse
 *    from a single key. Typical limits: 1200 requests/5 minutes (Cloudflare standard).
 *
 * 2. Per-IP Rate Limits: Implement IP-based limits as a fallback for failed
 *    authentication attempts to prevent brute force attacks.
 *
 * 3. Sliding Window: Use sliding window algorithms rather than fixed windows
 *    to prevent burst abuse at window boundaries.
 *
 * 4. Graduated Response: Start with warnings (429 + Retry-After header) before
 *    implementing hard blocks or temporary bans.
 *
 * 5. Failed Auth Tracking: Track failed authentication attempts separately
 *    with stricter limits (e.g., 5 failures/minute triggers temporary lockout).
 *
 * 6. Key-Specific Overrides: Allow certain API keys to have custom rate limits
 *    for high-volume legitimate use cases.
 *
 * @example
 * ```typescript
 * const strategy = new ApiKeyStrategy();
 * ```
 */
export class ApiKeyStrategy {
    name = 'api-key';
    /**
     * Checks if the request has both X-Auth-Email and X-Auth-Key headers
     */
    canHandle(c) {
        const email = c.req.header('X-Auth-Email');
        const apiKey = c.req.header('X-Auth-Key');
        return !!(email && apiKey);
    }
    /**
     * Authenticates the request using the API key
     */
    async authenticate(c) {
        const email = c.req.header('X-Auth-Email');
        const apiKey = c.req.header('X-Auth-Key');
        // Validate email format first
        const emailValidation = validateEmail(email);
        if (!emailValidation.valid) {
            return {
                success: false,
                error: {
                    code: ErrorCodes.AUTHENTICATION_ERROR,
                    message: emailValidation.error,
                },
            };
        }
        // Validate API key format and length
        const keyValidation = validateApiKey(apiKey);
        if (!keyValidation.valid) {
            return {
                success: false,
                error: {
                    code: ErrorCodes.INVALID_API_KEY,
                    message: keyValidation.error,
                },
            };
        }
        const store = getTokenStoreFromContext(c);
        const result = store.verifyApiKey(email, apiKey);
        if (!result || !result.valid) {
            return {
                success: false,
                error: {
                    code: ErrorCodes.INVALID_API_KEY,
                    message: 'Invalid API key',
                },
            };
        }
        // API keys have full access (legacy behavior)
        return {
            success: true,
            user: {
                id: result.userId,
                accountIds: ['*'],
                permissions: ['*:*'],
                email: result.email,
            },
        };
    }
}
/**
 * Checks for partial API key authentication (missing one header)
 *
 * @param c - Hono request context
 * @returns Error result if partial auth detected, null otherwise
 */
export function checkPartialApiKeyAuth(c) {
    const email = c.req.header('X-Auth-Email');
    const apiKey = c.req.header('X-Auth-Key');
    if (email && !apiKey) {
        return {
            success: false,
            error: {
                code: ErrorCodes.AUTHENTICATION_ERROR,
                message: 'Missing X-Auth-Key header',
            },
        };
    }
    if (!email && apiKey) {
        return {
            success: false,
            error: {
                code: ErrorCodes.AUTHENTICATION_ERROR,
                message: 'Missing X-Auth-Email header',
            },
        };
    }
    return null;
}
//# sourceMappingURL=api-key.js.map