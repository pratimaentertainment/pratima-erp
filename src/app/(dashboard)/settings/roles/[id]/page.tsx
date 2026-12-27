import { auth } from '@/auth';
import { RoleRepository } from '@/repositories/role.repository';
import { PermissionRepository } from '@/repositories/permission.repository';
import { redirect } from 'next/navigation';
import { PermissionMatrix } from '@/components/features/roles/permission-matrix';
import { serializePrisma } from '@/lib/serialize';
import { RoleMatrixHeader } from './role-matrix-header';

export const metadata = {
  title: 'Permission Matrix | FRAMIQ',
};

export default async function PermissionMatrixPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;
  const session = await auth();
  const user = session?.user as any;
  if (!user?.tenantId) redirect('/login');

  const roleId = resolvedParams.id;
  const role = await RoleRepository.getRoleWithPermissions(roleId, user.tenantId);
  
  if (!role) {
    redirect('/settings/roles');
  }

  const allPermissionsGrouped = await PermissionRepository.findAllGroupedByModule();
  
  return (
    <div className="flex-1 space-y-6 p-6 max-w-7xl mx-auto">
      <RoleMatrixHeader roleName={role.name} isSystem={role.isSystem} />

      <PermissionMatrix 
        role={serializePrisma(role)} 
        groupedPermissions={serializePrisma(allPermissionsGrouped)} 
      />
    </div>
  );
}
