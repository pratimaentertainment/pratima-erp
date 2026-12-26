import { getTenantProfileAction } from '@/actions/tenant.actions';
import { TenantForm } from './tenant-form';
import { TenantHeader } from './tenant-header';
import { redirect } from 'next/navigation';

export default async function TenantSettingsPage() {
  const result = await getTenantProfileAction();
  
  if (!result.success || !result.data) {
    redirect('/dashboard');
  }

  return (
    <div className="flex-1 space-y-6 p-8 pt-6 max-w-5xl mx-auto">
      <TenantHeader />
      <TenantForm initialData={result.data} />
    </div>
  );
}
