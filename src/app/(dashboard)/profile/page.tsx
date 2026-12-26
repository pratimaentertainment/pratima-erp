import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { UserRepository } from '@/repositories/user.repository';
import { ProfileClient } from './profile-client';

export default async function ProfilePage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect('/login');
  }

  const tenantId = (session.user as any)?.tenantId;
  if (!tenantId) {
    redirect('/login');
  }
  const user = await UserRepository.findById(tenantId, session.user.id);

  return (
    <ProfileClient
      user={
        user
          ? {
              name: user.name,
              email: user.email,
              phone: user.phone,
              roleLabel: user.roles.map((r) => r.role.name).join(', ').replace(/_/g, ' '),
            }
          : null
      }
    />
  );
}
