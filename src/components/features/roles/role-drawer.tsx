'use client';

import * as React from 'react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { RoleForm } from './role-form';
import { RoleColumnData } from './columns';
import { useTranslation } from '@/providers/i18n-context';

interface RoleDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  role: RoleColumnData | null;
  isCloning: boolean;
}

export function RoleDrawer({ open, onOpenChange, role, isCloning }: RoleDrawerProps) {
  const { t } = useTranslation();

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-md">
        <SheetHeader>
          <SheetTitle>
            {isCloning
              ? t('settings.roles.cloneRoleTitle')
              : role
                ? t('settings.roles.editRoleTitle')
                : t('settings.roles.createRoleBtn')}
          </SheetTitle>
          <SheetDescription>
            {isCloning
              ? t('settings.roles.cloneRoleDesc', { name: role?.name || '' })
              : role
                ? t('settings.roles.editRoleDesc')
                : t('settings.roles.createRoleDesc')}
          </SheetDescription>
        </SheetHeader>
        <div className="mt-6">
          <RoleForm 
            role={role} 
            isCloning={isCloning} 
            onSuccess={() => onOpenChange(false)} 
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
