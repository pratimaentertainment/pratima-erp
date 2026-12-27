import { auth } from '@/auth';
import { RoleService } from '@/services/role.service';
import { RoleRepository } from '@/repositories/role.repository';
import { RoleTable } from '@/components/features/roles/role-table';
import { redirect } from 'next/navigation';
import { serializePrisma } from '@/lib/serialize';
import { RolesHeader } from './roles-header';

export const metadata = {
  title: 'Roles & Permissions | FRAMIQ',
  description: 'Manage studio organizational roles and granular security permissions.',
};

export default async function SettingsRolesPage() {
  const session = await auth();
  const user = session?.user as any;
  if (!user?.tenantId) redirect('/login');

  // Idempotently repair and ensure scoped RBAC permissions are provisioned
  await RoleService.provisionTenantAdminRoles(user.tenantId);
  const roles = await RoleRepository.findRolesByTenant(user.tenantId);

  return (
    <div className="flex-1 space-y-6 p-6 max-w-7xl mx-auto">
      <RolesHeader />
      <RoleTable data={serializePrisma(roles)} />
    </div>
  );
}
