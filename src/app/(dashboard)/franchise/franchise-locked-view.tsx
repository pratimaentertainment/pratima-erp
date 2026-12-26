'use client';

import { FeatureLockGate } from '@/components/billing/feature-lock-gate';
import { useTranslation } from '@/providers/i18n-context';

export function FranchiseLockedView({ errorMessage }: { errorMessage?: string | null }) {
  const { t } = useTranslation();

  return (
    <FeatureLockGate
      featureKey="FRANCHISE_NETWORK"
      isUnlocked={false}
      customTitle={t('franchise.lockedTitle')}
      customDescription={errorMessage || t('franchise.lockedDescFallback')}
    >
      <div />
    </FeatureLockGate>
  );
}
