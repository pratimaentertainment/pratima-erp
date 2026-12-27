import * as React from 'react';
import {
  PlanFeatureKey,
  getFeatureDefinition,
} from '@/lib/constants/plan-features';
import { FeatureLockFallback } from './feature-lock-fallback';

export interface FeatureLockGateProps {
  featureKey: PlanFeatureKey;
  isUnlocked?: boolean;
  children: React.ReactNode;
  fallbackMode?: 'page' | 'card' | 'inline';
  customTitle?: string;
  customDescription?: string;
}

export function FeatureLockGate({
  featureKey,
  isUnlocked = false,
  children,
  fallbackMode = 'page',
  customTitle,
  customDescription,
}: FeatureLockGateProps) {
  if (isUnlocked) {
    return <>{children}</>;
  }

  const featureDef = getFeatureDefinition(featureKey);

  return (
    <FeatureLockFallback
      fallbackMode={fallbackMode}
      customTitle={customTitle}
      customDescription={customDescription}
      featureLabel={featureDef?.label}
      featureDescription={featureDef?.description}
      recommendedTier={featureDef?.recommendedTier}
    />
  );
}
