export const AUTHORIZED_PAYMENT_ADMIN_ROLES = new Set([
  'SUPER_ADMIN',
  'TENANT_OWNER',
  'TENANT_ADMIN',
  'STUDIO_OWNER',
  'OWNER',
  'ADMIN',
]);

const PERMITTED_PAYMENT_MODULES = new Set([
  'settings',
  'payments',
  'finance',
  'billing',
]);

export function normalizePaymentRoleKey(role: string | null | undefined): string {
  return String(role || '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
}

export interface PaymentPermissionContext {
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
 * Strict RBAC predicate for studio payment gateway credentials, guest pricing,
 * and manual UPI order approval.
 * Explicitly blocks MARKETING_MANAGER, EDITOR, DESIGNER, FREELANCER, STAFF,
 * CRM/marketing-only module permissions, inactive users, and cross-tenant callers.
 */
export function canManagePaymentSettings(ctx: PaymentPermissionContext): boolean {
  if (ctx.isActiveUser === false) return false;

  const normalizedSessionRole = normalizePaymentRoleKey(ctx.sessionRole);
  const normalizedDbRole = normalizePaymentRoleKey(ctx.dbUserRole);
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
    AUTHORIZED_PAYMENT_ADMIN_ROLES.has(normalizedSessionRole) ||
    AUTHORIZED_PAYMENT_ADMIN_ROLES.has(normalizedDbRole)
  ) {
    return true;
  }

  if (ctx.isSystemRole) {
    return true;
  }

  if (Array.isArray(ctx.tenantRoleNames)) {
    for (const roleName of ctx.tenantRoleNames) {
      if (AUTHORIZED_PAYMENT_ADMIN_ROLES.has(normalizePaymentRoleKey(roleName))) {
        return true;
      }
    }
  }

  if (Array.isArray(ctx.permissionModules)) {
    for (const mod of ctx.permissionModules) {
      const normalizedModule = String(mod || '').trim().toLowerCase();
      if (PERMITTED_PAYMENT_MODULES.has(normalizedModule)) {
        return true;
      }
    }
  }

  return false;
}
