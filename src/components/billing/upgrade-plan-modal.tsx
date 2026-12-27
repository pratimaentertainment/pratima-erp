'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button, buttonVariants } from '@/components/ui/button';
import { Sparkles, ArrowRight, Layers, Users, GitBranch } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/providers/i18n-context';

export interface UpgradePlanModalProps {
  open?: boolean;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  onClose?: () => void;
  title?: string;
  description?: string;
  requiredTier?: string;
  limitType?: 'branch' | 'branches' | 'staff' | 'feature';
  currentLimit?: number;
  featureName?: string;
}

export function UpgradePlanModal({
  open,
  isOpen,
  onOpenChange,
  onClose,
  title,
  description,
  requiredTier,
  limitType = 'feature',
  currentLimit,
  featureName,
}: UpgradePlanModalProps) {
  const { t } = useTranslation();
  const isModalOpen = Boolean(open ?? isOpen ?? false);
  const handleClose = () => {
    if (onOpenChange) onOpenChange(false);
    if (onClose) onClose();
  };

  const isBranchLimit = limitType === 'branch' || limitType === 'branches';

  const defaultTitle = isBranchLimit
    ? t('billingGate.branchLimitTitle')
    : limitType === 'staff'
    ? t('billingGate.staffQuotaTitle')
    : t('billingGate.featureLockedTitle');

  const effectiveLimit = currentLimit || (isBranchLimit ? 1 : 3);
  const branchUnit = effectiveLimit === 1 ? t('billingGate.branchSingle') : t('billingGate.branchPlural');

  const defaultDescription = isBranchLimit
    ? t('billingGate.branchLimitDesc', {
        limit: effectiveLimit,
        unit: branchUnit,
        tier: requiredTier || t('billingGate.proOrEnterpriseFallback'),
      })
    : limitType === 'staff'
    ? t('billingGate.staffQuotaDesc', {
        limit: effectiveLimit,
        tier: requiredTier || t('billingGate.proStudioFallback'),
      })
    : t('billingGate.featureModalDesc', {
        module: featureName || t('billingGate.thisModuleFallback'),
        tier: requiredTier || t('billingGate.proOrEnterpriseFallback'),
      });

  return (
    <Dialog open={isModalOpen} onOpenChange={(val) => { if (!val) handleClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="space-y-3">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-500">
            {isBranchLimit ? (
              <GitBranch className="h-6 w-6" />
            ) : limitType === 'staff' ? (
              <Users className="h-6 w-6" />
            ) : (
              <Sparkles className="h-6 w-6" />
            )}
          </div>
          <div className="text-center space-y-1">
            <DialogTitle className="text-xl font-bold font-heading">
              {title || defaultTitle}
            </DialogTitle>
            <Badge variant="outline" className="border-amber-500/30 text-amber-600 bg-amber-500/5 text-[10px] uppercase font-mono">
              {t('billingGate.tierQuotaGuardBadge')}
            </Badge>
          </div>
          <DialogDescription className="text-center text-sm text-muted-foreground pt-1">
            {description || defaultDescription}
          </DialogDescription>
        </DialogHeader>

        <div className="p-4 rounded-xl bg-muted/40 border border-border/60 text-xs space-y-2">
          <div className="font-semibold text-foreground flex items-center gap-2">
            <Layers className="h-3.5 w-3.5 text-primary" />
            <span>{t('billingGate.whyUpgradeTitle')}</span>
          </div>
          <ul className="space-y-1 text-muted-foreground pl-5 list-disc">
            <li>{t('billingGate.whyUpgrade1')}</li>
            <li>{t('billingGate.whyUpgrade2')}</li>
            <li>{t('billingGate.whyUpgrade3')}</li>
            <li>{t('billingGate.whyUpgrade4')}</li>
          </ul>
        </div>

        <DialogFooter className="flex flex-col sm:flex-row gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            className="w-full sm:w-auto text-xs"
            onClick={handleClose}
          >
            {t('common.cancel')}
          </Button>
          <Link
            href="/settings/billing"
            onClick={handleClose}
            className={cn(
              buttonVariants({ variant: 'default' }),
              'w-full sm:flex-1 text-xs gap-1.5 font-semibold bg-primary hover:bg-primary/90 inline-flex items-center justify-center'
            )}
          >
            <span>{t('billingGate.viewPlansUpgradeBtn')}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
