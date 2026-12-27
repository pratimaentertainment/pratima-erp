'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useTranslation } from '@/providers/i18n-context';

export function RoleMatrixHeader({ roleName, isSystem }: { roleName: string; isSystem: boolean }) {
  const { t } = useTranslation();

  return (
    <div className="flex items-center gap-3">
      <Link href="/settings/roles">
        <Button variant="ghost" size="icon" className="h-8 w-8">
          <ArrowLeft className="h-4 w-4" />
        </Button>
      </Link>
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
          {t('settings.roles.matrixTitle', { name: roleName })}
        </h1>
        <p className="text-muted-foreground text-sm mt-0.5">
          {isSystem ? t('settings.roles.systemRoleDesc') : t('settings.roles.customRoleDesc')}
        </p>
      </div>
    </div>
  );
}
