import { auth } from '@/auth';
import { RoleRepository } from '@/repositories/role.repository';
import { PermissionRepository } from '@/repositories/permission.repository';
import { redirect } from 'next/navigation';
import { PermissionMatrix } from '@/components/features/roles/permission-matrix';
import { serializePrisma } from '@/lib/serialize';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';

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
      <div className="flex items-center gap-3">
        <Link href="/settings/roles">
          <Button variant="ghost" size="icon" className="h-8 w-8">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            Permissions: {role.name}
          </h1>
          <p className="text-muted-foreground text-sm mt-0.5">
            {role.isSystem 
              ? 'This is a System role with fixed administrative access boundaries.' 
              : 'Configure granular module permissions and action boundaries for this role.'}
          </p>
        </div>
      </div>

      <PermissionMatrix 
        role={serializePrisma(role)} 
        groupedPermissions={serializePrisma(allPermissionsGrouped)} 
      />
    </div>
  );
}
