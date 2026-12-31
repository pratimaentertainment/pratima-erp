import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getGuestLeadsAction } from '@/actions/marketing.actions';
import { listTenantGuestPhotoOrdersAction } from '@/actions/guest-payment.actions';
import { GuestLeadsClient } from './guest-leads-client';
import { FeatureLockGate } from '@/components/billing/feature-lock-gate';
import { getTenantEntitlements } from '@/services/billing/entitlement.service';
import { RoleService } from '@/services/role.service';
import { canManageGuestPortal } from '@/lib/portal/guest-portal-rbac';
import { canManagePaymentSettings } from '@/lib/payments/payment-rbac';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Guest Leads & Marketing Hub | FRAMIQ',
  description:
    'Track guest leads captured via Universal Studio QR standees, manage photo fulfillment, and launch zero-cost Click-to-WhatsApp promotional campaigns.',
};

export default async function MarketingHubPage() {
  const session = await auth();

  if (!session?.user) {
    redirect('/login');
  }

  const user = session.user as any;
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const tenantId = user?.tenantId;

  if (!tenantId && !isSuperAdmin) {
    redirect('/settings/tenant');
  }

  let isUnlocked = isSuperAdmin;
  if (!isUnlocked && tenantId) {
    const entitlements = await getTenantEntitlements(tenantId);
    isUnlocked = entitlements.features.includes('GOOGLE_BUSINESS');
  }

  // Fetch Studio Tenant branding, Universal QR configurations, and toggle RBAC
  const [tenant, dbUser, dbRoles, effectivePermissions] = await Promise.all([
    tenantId
      ? prisma.tenant.findUnique({
          where: { id: tenantId },
          select: {
            id: true,
            name: true,
            tradeName: true,
            companyLegalName: true,
            slug: true,
            universalStudioQrCode: true,
            isAIGuestPortalEnabled: true,
          },
        })
      : Promise.resolve(null),
    user?.id
      ? prisma.user.findFirst({
          where: isSuperAdmin
            ? { id: user.id, deletedAt: null, isActive: true }
            : { id: user.id, tenantId, deletedAt: null, isActive: true },
          select: { id: true, tenantId: true, role: true, isActive: true },
        })
      : Promise.resolve(null),
    user?.id
      ? prisma.userRole.findMany({
          where: {
            userId: user.id,
            user: isSuperAdmin ? { deletedAt: null } : { tenantId, deletedAt: null },
          },
          include: {
            role: { select: { name: true, isSystem: true } },
          },
        })
      : Promise.resolve([]),
    user?.id ? RoleService.getEffectivePermissions(user.id) : Promise.resolve([]),
  ]);

  const paymentPermCtx = {
    sessionRole: user?.role,
    dbUserRole: dbUser?.role,
    tenantRoleNames: dbRoles.map((ur) => ur.role.name),
    isSystemRole: dbRoles.some((ur) => ur.role.isSystem),
    permissionModules: effectivePermissions.map((p) => p.module),
    isActiveUser: Boolean(dbUser && dbUser.isActive),
    sessionTenantId: tenantId || null,
    userTenantId: dbUser?.tenantId || null,
  };

  const canTogglePortal = canManageGuestPortal(paymentPermCtx);
  const canManagePaymentOrders = canManagePaymentSettings(paymentPermCtx);

  const studioName =
    tenant?.tradeName || tenant?.companyLegalName || tenant?.name || 'Pratima Photography Studio';

  // Fetch guest leads (and guest photo orders only if authorized to manage payments)
  const [leadsResponse, ordersResponse] = await Promise.all([
    getGuestLeadsAction(tenantId),
    canManagePaymentOrders ? listTenantGuestPhotoOrdersAction() : Promise.resolve(null),
  ]);
  const initialLeads = leadsResponse.success && leadsResponse.data ? leadsResponse.data : [];
  const initialOrders =
    ordersResponse && ordersResponse.success && ordersResponse.data ? ordersResponse.data : [];

  return (
    <FeatureLockGate featureKey="GOOGLE_BUSINESS" isUnlocked={isUnlocked}>
      <div className="p-4 md:p-8 max-w-7xl mx-auto space-y-6">
        <GuestLeadsClient
          initialLeads={initialLeads}
          studioName={studioName}
          tenantSlug={tenant?.slug || tenant?.id || ''}
          universalQrCode={tenant?.universalStudioQrCode || ''}
          isGuestPortalEnabled={Boolean(tenant?.isAIGuestPortalEnabled)}
          canTogglePortal={canTogglePortal}
          canManagePaymentOrders={canManagePaymentOrders}
          initialOrders={initialOrders}
        />
      </div>
    </FeatureLockGate>
  );
}
