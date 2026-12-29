export const AUTHORIZED_GUEST_PORTAL_ROLES = new Set([
  'SUPER_ADMIN',
  'TENANT_OWNER',
  'STUDIO_OWNER',
  'OWNER',
  'TENANT_ADMIN',
  'ADMIN',
  'MANAGER',
  'BRANCH_MANAGER',
  'MARKETING_MANAGER',
]);

const PERMITTED_GUEST_PORTAL_MODULES = new Set([
  'marketing',
  'guest_leads',
  'settings',
  'tenant',
  'leads',
  'inquiries',
]);

export function normalizePortalRoleKey(role: string | null | undefined): string {
  return String(role || '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
}

export interface GuestPortalPermissionContext {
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
 * Pure RBAC predicate separating tenant-level Studio Owner / Admin control
 * from Super Admin SaaS billing/entitlement gating.
 */
export function canManageGuestPortal(ctx: GuestPortalPermissionContext): boolean {
  if (ctx.isActiveUser === false) return false;

  const isSuperAdmin =
    normalizePortalRoleKey(ctx.sessionRole) === 'SUPER_ADMIN' ||
    normalizePortalRoleKey(ctx.dbUserRole) === 'SUPER_ADMIN';

  // Enforce strict tenant isolation for all non-SUPER_ADMIN accounts
  if (!isSuperAdmin) {
    if (!ctx.sessionTenantId || !ctx.userTenantId || ctx.sessionTenantId !== ctx.userTenantId) {
      return false;
    }
  }

  if (ctx.isSystemRole) return true;

  for (const role of [ctx.sessionRole, ctx.dbUserRole, ...(ctx.tenantRoleNames || [])]) {
    const norm = normalizePortalRoleKey(role);
    if (!norm) continue;
    if (AUTHORIZED_GUEST_PORTAL_ROLES.has(norm)) {
      return true;
    }
    if (
      norm.includes('OWNER') ||
      norm.includes('ADMIN') ||
      norm === 'BRANCH_MANAGER' ||
      norm === 'MARKETING_MANAGER'
    ) {
      return true;
    }
  }

  for (const mod of ctx.permissionModules || []) {
    const cleanMod = String(mod || '').trim().toLowerCase();
    if (PERMITTED_GUEST_PORTAL_MODULES.has(cleanMod)) {
      return true;
    }
  }

  return false;
}
