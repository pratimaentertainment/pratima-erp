'use server';

import { auth } from '@/auth';
import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';
import { serializePrisma } from '@/lib/serialize';
import { RoleService } from '@/services/role.service';
import {
  paymentDetailsFormSchema,
  normalizePaymentDetails,
  type StudioPaymentDetailsFormInput,
} from '@/lib/validations/payment-details.schema';

async function validatePaymentSettingsSession(requireWriteAccess = false) {
  const session = await auth();
  const user = session?.user as
    | {
        id?: string;
        tenantId?: string;
        role?: string;
        roles?: string[];
      }
    | undefined;

  if (!user?.tenantId || !user?.id) {
    throw new Error('Unauthorized: Active tenant session required.');
  }

  const userRole = await RoleService.getUserRole(user.id);
  const normalizedRole = (userRole || user.role || '').toUpperCase().replace(/[^A-Z]/g, '');

  const isPrivilegedRole = [
    'SUPERADMIN',
    'TENANTOWNER',
    'STUDIOOWNER',
    'ADMIN',
    'OWNER',
    'ACCOUNTANT',
    'FINANCE',
    'FINANCEMANAGER',
  ].includes(normalizedRole);

  if (!isPrivilegedRole) {
    const hasPerm = await RoleService.hasAnyPermission(user.id, [
      { module: 'Tenants', action: requireWriteAccess ? 'Update' : 'View' },
      { module: 'Tenants', action: 'Manage' },
      { module: 'Finance', action: requireWriteAccess ? 'Update' : 'View' },
      { module: 'Finance', action: 'Manage' },
      { module: 'Invoice', action: requireWriteAccess ? 'Update' : 'View' },
    ]);

    if (!hasPerm) {
      throw new Error(
        'Forbidden: Only Studio Owners, Admins, or Finance Managers can manage studio receiving bank/UPI settings.'
      );
    }
  }

  return {
    tenantId: user.tenantId,
    userId: user.id,
  };
}

export async function getStudioPaymentDetailsAction() {
  try {
    const { tenantId } = await validatePaymentSettingsSession(false);

    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true,
        name: true,
        tradeName: true,
        companyLegalName: true,
        bankDetails: true,
        updatedAt: true,
      },
    });

    if (!tenant) {
      return { success: false, error: 'Studio tenant profile not found.' };
    }

    const studioName = tenant.tradeName || tenant.companyLegalName || tenant.name;
    const normalized = normalizePaymentDetails(tenant.bankDetails);

    return {
      success: true,
      data: serializePrisma({
        studioName,
        paymentDetails: normalized,
        updatedAt: tenant.updatedAt,
      }),
    };
  } catch (error: any) {
    console.error('[GET_STUDIO_PAYMENT_DETAILS_ERROR]', error);
    return {
      success: false,
      error: error?.message || 'Failed to load studio payment details.',
    };
  }
}

export async function updateStudioPaymentDetailsAction(input: StudioPaymentDetailsFormInput) {
  try {
    const { tenantId, userId } = await validatePaymentSettingsSession(true);
    const parsed = paymentDetailsFormSchema.parse(input);

    // Strip confirmation-only input before persisting
    const { confirmAccountNumber: _ignoredConfirm, ...cleanPaymentDetails } = parsed;

    const updated = await prisma.$transaction(async (tx) => {
      const existingTenant = await tx.tenant.findUnique({
        where: { id: tenantId },
        select: { id: true, bankDetails: true },
      });

      if (!existingTenant) {
        throw new Error('Studio tenant not found.');
      }

      const saved = await tx.tenant.update({
        where: { id: tenantId },
        data: {
          bankDetails: cleanPaymentDetails as any,
        },
        select: {
          id: true,
          name: true,
          tradeName: true,
          bankDetails: true,
          updatedAt: true,
        },
      });

      await tx.auditLog.create({
        data: {
          tenantId,
          userId,
          action: 'TENANT_PAYMENT_DETAILS_UPDATED',
          entityType: 'Tenant',
          entityId: tenantId,
          oldValues: existingTenant.bankDetails ? (existingTenant.bankDetails as any) : undefined,
          newValues: cleanPaymentDetails as any,
        },
      });

      return saved;
    });

    revalidatePath('/settings');
    revalidatePath('/settings/payments');
    revalidatePath('/finance/invoices');
    revalidatePath('/operations/bookings');
    revalidatePath('/sales/quotations');
    revalidatePath('/portal');

    return {
      success: true,
      data: serializePrisma({
        paymentDetails: normalizePaymentDetails(updated.bankDetails),
        updatedAt: updated.updatedAt,
      }),
    };
  } catch (error: any) {
    console.error('[UPDATE_STUDIO_PAYMENT_DETAILS_ERROR]', error);
    return {
      success: false,
      error: error?.issues?.[0]?.message || error?.message || 'Failed to save payment details.',
    };
  }
}
