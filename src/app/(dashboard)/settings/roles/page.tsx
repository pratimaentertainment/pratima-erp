import { auth } from '@/auth';
import { RoleService } from '@/services/role.service';
import { RoleRepository } from '@/repositories/role.repository';
import { RoleTable } from '@/components/features/roles/role-table';
import { redirect } from 'next/navigation';
import { serializePrisma } from '@/lib/serialize';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';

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
      <div className="flex items-center gap-3">
        <Link href="/settings">
          <Button variant="ghost" size="icon" className="h-8 w-8">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Roles &amp; Permissions</h1>
          <p className="text-muted-foreground text-sm mt-0.5">
            Configure role definitions and access boundaries across studio departments.
          </p>
        </div>
      </div>

      <RoleTable data={serializePrisma(roles)} />
    </div>
  );
}
