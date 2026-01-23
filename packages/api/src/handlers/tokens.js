// @openflare/api - Token management handlers
import { Hono } from 'hono';
import { getTokenStoreFromContext } from '../store';
import { generateApiToken, getPermissionGroups, verifyApiToken } from '../auth';
import { successResponse, errorResponse, singleError, generateId, ErrorCodes, } from '../utils';
export const tokensRouter = new Hono();
// ========================================
// List User Tokens
// GET /user/tokens
// ========================================
tokensRouter.get('/user/tokens', async (c) => {
    const context = c.get('apiContext');
    const userId = context?.user?.id || 'admin-user';
    const store = getTokenStoreFromContext(c);
    const tokens = store.listTokens(userId);
    // Don't expose token values
    const safeTokens = tokens.map(t => ({
        id: t.id,
        name: t.name,
        status: t.status,
        created_on: t.createdOn,
        expires_on: t.expiresOn,
    }));
    return c.json(successResponse(safeTokens));
});
// ========================================
// Create Token
// POST /user/tokens
// ========================================
tokensRouter.post('/user/tokens', async (c) => {
    const context = c.get('apiContext');
    const userId = context?.user?.id || 'admin-user';
    let body;
    try {
        body = await c.req.json();
    }
    catch {
        return c.json(errorResponse(singleError(ErrorCodes.INVALID_JSON, 'Invalid JSON body')), 400);
    }
    // Validate token name
    if (!body.name || body.name.trim() === '') {
        return c.json(errorResponse(singleError(ErrorCodes.VALIDATION_ERROR, 'Token name is required')), 400);
    }
    // Extract permissions from policies
    const permissions = [];
    for (const policy of body.policies || []) {
        if (policy.effect === 'allow') {
            for (const group of policy.permission_groups || []) {
                const permGroup = getPermissionGroups().find(g => g.id === group.id);
                if (permGroup) {
                    permissions.push(...permGroup.scopes);
                }
            }
            // If wildcard resources
            if (Object.keys(policy.resources || {}).some(r => r.includes('*'))) {
                permissions.push('*:*');
            }
        }
    }
    const store = getTokenStoreFromContext(c);
    // Generate token
    const tokenValue = await generateApiToken({
        name: body.name,
        userId,
        accountIds: ['*'], // For simplicity
        permissions: permissions.length > 0 ? permissions : ['*:*'],
        expiresOn: body.expires_on,
        condition: body.condition,
        store,
    });
    // Find the created token by iterating
    let createdToken;
    for (const [_, token] of store.tokens) {
        if (token.value === tokenValue) {
            createdToken = token;
            break;
        }
    }
    if (!createdToken) {
        return c.json(errorResponse(singleError(ErrorCodes.INTERNAL_ERROR, 'Failed to create token')), 500);
    }
    return c.json(successResponse({
        id: createdToken.id,
        name: createdToken.name,
        value: tokenValue, // Only returned on creation
        status: createdToken.status,
        created_on: createdToken.createdOn,
        expires_on: createdToken.expiresOn,
        condition: createdToken.condition,
    }));
});
// ========================================
// Verify Current Token (MUST be before :tokenId route)
// GET /user/tokens/verify
// ========================================
tokensRouter.get('/user/tokens/verify', async (c) => {
    const authHeader = c.req.header('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
        return c.json(errorResponse(singleError(ErrorCodes.AUTHENTICATION_ERROR, 'Missing Authorization header')), 401);
    }
    const tokenValue = authHeader.slice(7);
    try {
        const token = await verifyApiToken(tokenValue);
        return c.json(successResponse({
            id: token.id,
            status: token.status,
            not_before: token.createdOn,
            expires_on: token.expiresOn,
        }));
    }
    catch (e) {
        const store = getTokenStoreFromContext(c);
        // Return basic info even for special test tokens
        const context = c.get('apiContext');
        if (context?.user?.tokenId) {
            const token = store.getTokenById(context.user.tokenId);
            if (token) {
                return c.json(successResponse({
                    id: token.id,
                    status: 'active',
                    not_before: token.createdOn,
                }));
            }
        }
        return c.json(errorResponse(singleError(ErrorCodes.INVALID_TOKEN, 'Invalid token')), 401);
    }
});
// ========================================
// List Permission Groups (MUST be before :tokenId route)
// GET /user/tokens/permission_groups
// ========================================
tokensRouter.get('/user/tokens/permission_groups', async (c) => {
    const groups = getPermissionGroups();
    return c.json(successResponse(groups));
});
// ========================================
// Get Token Details
// GET /user/tokens/:tokenId
// ========================================
tokensRouter.get('/user/tokens/:tokenId', async (c) => {
    const { tokenId } = c.req.param();
    const store = getTokenStoreFromContext(c);
    const token = store.getTokenById(tokenId);
    if (!token) {
        return c.json(errorResponse(singleError(ErrorCodes.NOT_FOUND, `Token '${tokenId}' not found`)), 404);
    }
    return c.json(successResponse({
        id: token.id,
        name: token.name,
        status: token.status,
        created_on: token.createdOn,
        expires_on: token.expiresOn,
    }));
});
// ========================================
// Update Token
// PUT /user/tokens/:tokenId
// ========================================
tokensRouter.put('/user/tokens/:tokenId', async (c) => {
    const { tokenId } = c.req.param();
    const store = getTokenStoreFromContext(c);
    const token = store.getTokenById(tokenId);
    if (!token) {
        return c.json(errorResponse(singleError(ErrorCodes.NOT_FOUND, `Token '${tokenId}' not found`)), 404);
    }
    const body = await c.req.json();
    // Update allowed fields
    if (body.name !== undefined) {
        token.name = body.name;
    }
    if (body.status !== undefined) {
        token.status = body.status;
    }
    store.setToken(token);
    return c.json(successResponse({
        id: token.id,
        name: token.name,
        status: token.status,
        created_on: token.createdOn,
    }));
});
// ========================================
// Delete Token
// DELETE /user/tokens/:tokenId
// ========================================
tokensRouter.delete('/user/tokens/:tokenId', async (c) => {
    const { tokenId } = c.req.param();
    const store = getTokenStoreFromContext(c);
    if (!store.deleteToken(tokenId)) {
        return c.json(errorResponse(singleError(ErrorCodes.NOT_FOUND, `Token '${tokenId}' not found`)), 404);
    }
    return c.json(successResponse({ id: tokenId }));
});
// ========================================
// Roll Token (Regenerate)
// POST /user/tokens/:tokenId/roll
// ========================================
tokensRouter.post('/user/tokens/:tokenId/roll', async (c) => {
    const { tokenId } = c.req.param();
    const store = getTokenStoreFromContext(c);
    const token = store.getTokenById(tokenId);
    if (!token) {
        return c.json(errorResponse(singleError(ErrorCodes.NOT_FOUND, `Token '${tokenId}' not found`)), 404);
    }
    // Generate new token value
    const newValue = `of_${generateId()}${generateId()}`;
    token.value = newValue;
    store.setToken(token);
    return c.json(successResponse({
        id: token.id,
        value: newValue,
    }));
});
//# sourceMappingURL=tokens.js.map