import type { PermissionGroup } from '../types';
/**
 * Built-in permission groups compatible with Cloudflare API
 */
export declare const PERMISSION_GROUPS: PermissionGroup[];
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
export declare function getPermissionGroups(): PermissionGroup[];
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
export declare function getPermissionGroupById(id: string): PermissionGroup | undefined;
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
export declare function resolvePermissionScopes(groupIds: string[]): string[];
//# sourceMappingURL=permissions.d.ts.map