import { redirect } from 'next/navigation';
import { getStorefrontSettingsAction } from '@/actions/storefront-settings.actions';
import { StorefrontSettingsClient } from './storefront-settings-client';
import { StorefrontHeader } from './storefront-header';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Storefront Manager | FRAMIQ',
  description:
    'Customize your studio storefront theme, accent color, hero slider, brand tenets, and WhatsApp OpenGraph preview.',
};

export default async function StorefrontSettingsPage() {
  const result = await getStorefrontSettingsAction();

  if (!result.success || !result.data) {
    redirect('/dashboard');
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-6">
      <StorefrontHeader />
      <StorefrontSettingsClient initialData={result.data} />
    </div>
  );
}
