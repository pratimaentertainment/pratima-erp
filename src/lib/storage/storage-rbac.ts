export const AUTHORIZED_STORAGE_ADMIN_ROLES = new Set([
  'SUPER_ADMIN',
  'TENANT_OWNER',
  'STUDIO_OWNER',
  'OWNER',
  'TENANT_ADMIN',
  'ADMIN',
]);

const PERMITTED_STORAGE_MODULES = new Set([
  'settings',
  'storage',
  'integrations',
  'byos',
]);

export function normalizeStorageRoleKey(role: string | null | undefined): string {
  return String(role || '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
}

export interface StoragePermissionContext {
  sessionRole?: string | null;
  dbUserRole?: string | null;
  tenantRoleNames?: Array<string | null | undefined>;
  isSystemRole?: boolean;
  permissionModules?: Array<string | null | undefined>;
  isActiveUser?: boolean;
  sessionTenantId?: string | null;
  userTenantId?: string | null;
}

/**
 * Strict RBAC predicate for BYOS cloud storage credentials & live self-tests.
 * Explicitly excludes marketing/CRM/lead roles (e.g. MARKETING_MANAGER, MANAGER)
 * and editor/freelancer roles unless they hold explicit storage/settings/admin grants.
 */
export function canManageStorageSettings(ctx: StoragePermissionContext): boolean {
  if (ctx.isActiveUser === false) return false;

  const normalizedSessionRole = normalizeStorageRoleKey(ctx.sessionRole);
  const normalizedDbRole = normalizeStorageRoleKey(ctx.dbUserRole);
  const isSuperAdmin =
    normalizedSessionRole === 'SUPER_ADMIN' || normalizedDbRole === 'SUPER_ADMIN';

  if (
    !isSuperAdmin &&
    ctx.sessionTenantId &&
    ctx.userTenantId &&
    ctx.sessionTenantId !== ctx.userTenantId
  ) {
    return false;
  }

  if (
    AUTHORIZED_STORAGE_ADMIN_ROLES.has(normalizedSessionRole) ||
    AUTHORIZED_STORAGE_ADMIN_ROLES.has(normalizedDbRole)
  ) {
    return true;
  }

  if (ctx.isSystemRole) {
    return true;
  }

  if (Array.isArray(ctx.tenantRoleNames)) {
    for (const roleName of ctx.tenantRoleNames) {
      if (AUTHORIZED_STORAGE_ADMIN_ROLES.has(normalizeStorageRoleKey(roleName))) {
        return true;
      }
    }
  }

  if (Array.isArray(ctx.permissionModules)) {
    for (const mod of ctx.permissionModules) {
      const normalizedModule = String(mod || '').trim().toLowerCase();
      if (PERMITTED_STORAGE_MODULES.has(normalizedModule)) {
        return true;
      }
    }
  }

  return false;
}
