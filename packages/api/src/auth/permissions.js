// @openflare/api - Permission management
/**
 * Built-in permission groups compatible with Cloudflare API
 */
export const PERMISSION_GROUPS = [
    {
        id: 'workers-scripts-read',
        name: 'Workers Scripts Read',
        scopes: ['workers:read'],
    },
    {
        id: 'workers-scripts-write',
        name: 'Workers Scripts Write',
        scopes: ['workers:write'],
    },
    {
        id: 'workers-scripts-delete',
        name: 'Workers Scripts Delete',
        scopes: ['workers:delete'],
    },
    {
        id: 'durable-objects-read',
        name: 'Durable Objects Read',
        scopes: ['durable_objects:read'],
    },
    {
        id: 'durable-objects-write',
        name: 'Durable Objects Write',
        scopes: ['durable_objects:write'],
    },
    {
        id: 'durable-objects-delete',
        name: 'Durable Objects Delete',
        scopes: ['durable_objects:delete'],
    },
    {
        id: 'account-settings-read',
        name: 'Account Settings Read',
        scopes: ['accounts:read'],
    },
    {
        id: 'account-settings-write',
        name: 'Account Settings Write',
        scopes: ['accounts:write'],
    },
];
/**
 * Gets all available permission groups
 *
 * @returns Array of permission groups
 *
 * @example
 * ```typescript
 * const groups = getPermissionGroups();
 * console.log(groups.map(g => g.id));
 * // ['workers-scripts-read', 'workers-scripts-write', ...]
 * ```
 */
export function getPermissionGroups() {
    return PERMISSION_GROUPS;
}
/**
 * Gets a permission group by ID
 *
 * @param id - Permission group ID
 * @returns Permission group or undefined
 *
 * @example
 * ```typescript
 * const group = getPermissionGroupById('workers-scripts-read');
 * // { id: 'workers-scripts-read', name: 'Workers Scripts Read', scopes: ['workers:read'] }
 * ```
 */
export function getPermissionGroupById(id) {
    return PERMISSION_GROUPS.find(g => g.id === id);
}
/**
 * Resolves permission group IDs to their scopes
 *
 * @param groupIds - Array of permission group IDs
 * @returns Array of unique permission scopes
 *
 * @example
 * ```typescript
 * const scopes = resolvePermissionScopes(['workers-scripts-read', 'workers-scripts-write']);
 * // ['workers:read', 'workers:write']
 * ```
 */
export function resolvePermissionScopes(groupIds) {
    const scopes = new Set();
    for (const id of groupIds) {
        const group = getPermissionGroupById(id);
        if (group) {
            for (const scope of group.scopes) {
                scopes.add(scope);
            }
        }
    }
    return Array.from(scopes);
}
//# sourceMappingURL=permissions.js.map