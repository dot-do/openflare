// @openflare/api - Authentication module
// Middleware
export { createAuthMiddleware } from './middleware';
// Token management
export { verifyApiToken, verifyApiTokenSafe, verifyApiKey, generateApiToken, rollToken, disableToken, validateTokenFormat, isTokenExpiredWithSkew, isTokenWithinMaxAge, 
// Constants
TOKEN_PREFIX, MIN_TOKEN_LENGTH, MAX_TOKEN_LENGTH, TOKEN_CHARSET_REGEX, CLOCK_SKEW_TOLERANCE_MS, DEFAULT_ISSUER, } from './token';
// Permissions
export { getPermissionGroups, getPermissionGroupById, resolvePermissionScopes, PERMISSION_GROUPS, } from './permissions';
// Strategies
export { BearerTokenStrategy } from './strategies/bearer-token';
export { ApiKeyStrategy, checkPartialApiKeyAuth } from './strategies/api-key';
//# sourceMappingURL=index.js.map