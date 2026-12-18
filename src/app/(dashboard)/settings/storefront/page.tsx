import { redirect } from 'next/navigation';
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import { getStorefrontSettingsAction } from '@/actions/storefront-settings.actions';
import { StorefrontSettingsClient } from './storefront-settings-client';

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
      <div className="flex items-center gap-3">
        <Link
          href="/settings"
          className="p-2 border rounded-lg hover:bg-accent transition-colors shrink-0"
          title="Back to Settings"
        >
          <ChevronLeft className="w-5 h-5 text-muted-foreground" />
        </Link>
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            Storefront Manager
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Design your studio&apos;s public storefront theme, hero slider, craft pillars, and WhatsApp share preview.
          </p>
        </div>
      </div>

      <StorefrontSettingsClient initialData={result.data} />
    </div>
  );
}
