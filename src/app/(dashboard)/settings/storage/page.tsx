import { auth } from '@/auth';
import { redirect } from 'next/navigation';
import { getStorageIntegrationsAction } from '@/actions/storage.actions';
import { StorageIntegrationClient } from './storage-integration-client';
import { StorageHeader } from './storage-header';
import { FeatureLockGate } from '@/components/billing/feature-lock-gate';
import { getTenantEntitlements } from '@/services/billing/entitlement.service';

export const metadata = {
  title: 'Cloud Storage (BYOS) | FRAMIQ',
  description: 'Connect your own Google Drive, AWS S3, or Cloudflare R2 storage accounts.',
};

export default async function StorageSettingsPage() {
  const session = await auth();
  const user = session?.user as any;

  if (!user?.tenantId) {
    redirect('/login');
  }

  const isSuperAdmin = user.role === 'SUPER_ADMIN';
  let isUnlocked = isSuperAdmin;
  if (!isUnlocked && user.tenantId) {
    const entitlements = await getTenantEntitlements(user.tenantId);
    isUnlocked = entitlements.features.includes('CLOUD_STORAGE_BYOS');
  }

  const result = await getStorageIntegrationsAction();
  const initialIntegrations = result.success && result.data ? (result.data as any[]) : [];

  return (
    <FeatureLockGate featureKey="CLOUD_STORAGE_BYOS" isUnlocked={isUnlocked}>
      <div className="p-6 max-w-6xl mx-auto space-y-6">
        <StorageHeader />

        <StorageIntegrationClient initialIntegrations={initialIntegrations} />
      </div>
    </FeatureLockGate>
  );
}
