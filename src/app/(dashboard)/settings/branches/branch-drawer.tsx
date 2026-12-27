'use client';

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { BranchForm } from './branch-form';
import { useTranslation } from '@/providers/i18n-context';

interface BranchDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  branch?: any;
}

export function BranchDrawer({ open, onOpenChange, branch }: BranchDrawerProps) {
  const { t } = useTranslation();

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-[600px] overflow-y-auto">
        <SheetHeader>
          <SheetTitle>
            {branch ? t('settings.branches.editDrawerTitle') : t('settings.branches.addDrawerTitle')}
          </SheetTitle>
          <SheetDescription>
            {branch ? t('settings.branches.editDrawerDesc') : t('settings.branches.addDrawerDesc')}
          </SheetDescription>
        </SheetHeader>
        <div className="mt-6">
          <BranchForm 
            initialData={branch} 
            onSuccess={() => onOpenChange(false)} 
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
