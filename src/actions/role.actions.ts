'use server';

import { auth } from '@/auth';
import { RoleService } from '@/services/role.service';
import { prisma } from '@/lib/prisma';
import { revalidatePath } from 'next/cache';

function verifyAdminRole(session: any) {
  const user = session?.user;
  if (!user || !user.tenantId) throw new Error('Unauthorized: No active tenant session');
  const role = (user.role || '').toUpperCase();
  const allowed = ['SUPER_ADMIN', 'TENANT_OWNER', 'STUDIO_OWNER', 'ADMIN', 'TENANT_ADMIN'];
  if (!allowed.includes(role)) {
    throw new Error('Forbidden: Only Studio Owners and Administrators can manage organizational roles and permissions');
  }
}

export async function createRoleAction(data: { name: string; description?: string }) {
  const session = await auth();
  try {
    verifyAdminRole(session);
    const role = await RoleService.createRole((session!.user as any).tenantId, data as any);
    revalidatePath('/settings/roles');
    return { success: true, data: role };
  } catch (error: unknown) {
    const e = error as Error;
    return { success: false, error: e.message || 'Failed to create role' };
  }
}

export async function updateRoleAction(roleId: string, data: { name: string; description?: string }) {
  const session = await auth();
  try {
    verifyAdminRole(session);
    const role = await RoleService.updateRole((session!.user as any).tenantId, roleId, data as any);
    revalidatePath('/settings/roles');
    revalidatePath(`/settings/roles/${roleId}`);
    return { success: true, data: role };
  } catch (error: unknown) {
    const e = error as Error;
    return { success: false, error: e.message || 'Failed to update role' };
  }
}

export async function deleteRoleAction(roleId: string) {
  const session = await auth();
  try {
    verifyAdminRole(session);
    await RoleService.deleteRole((session!.user as any).tenantId, roleId);
    revalidatePath('/settings/roles');
    return { success: true };
  } catch (error: unknown) {
    const e = error as Error;
    return { success: false, error: e.message || 'Failed to delete role' };
  }
}

export async function cloneRoleAction(sourceRoleId: string, newName: string) {
  const session = await auth();
  try {
    verifyAdminRole(session);
    const role = await RoleService.cloneRole((session!.user as any).tenantId, sourceRoleId, newName);
    revalidatePath('/settings/roles');
    return { success: true, data: role };
  } catch (error: unknown) {
    const e = error as Error;
    return { success: false, error: e.message || 'Failed to clone role' };
  }
}

export async function updateRolePermissionsAction(roleId: string, newPermissionIds: string[]) {
  const session = await auth();
  try {
    verifyAdminRole(session);
    const tenantId = (session!.user as any).tenantId;

    // Check old permissions to record audit log diff
    const oldRole = await (prisma as any).tenantRole.findUnique({
      where: { id: roleId },
      include: { permissions: true },
    });

    await RoleService.assignPermissions(tenantId, roleId, newPermissionIds);

    // Create Audit Log Diff
    const oldIds: string[] = oldRole?.permissions.map((p: { permissionId: string }) => p.permissionId) || [];
    const added = newPermissionIds.filter((id: string) => !oldIds.includes(id));
    const removed = oldIds.filter((id: string) => !newPermissionIds.includes(id));

    await prisma.auditLog.create({
      data: {
        tenantId,
        userId: session!.user!.id!,
        action: 'ROLE_PERMISSIONS_UPDATED',
        entityType: 'Role',
        entityId: roleId,
        details: JSON.stringify({ added, removed }),
      } as any,
    });

    revalidatePath('/settings/roles');
    revalidatePath(`/settings/roles/${roleId}`);
    return { success: true };
  } catch (error: unknown) {
    const e = error as Error;
    return { success: false, error: e.message || 'Failed to update permissions' };
  }
}
