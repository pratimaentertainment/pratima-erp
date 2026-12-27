'use client';

import { useTranslation } from '@/providers/i18n-context';

export function BranchAssignmentHeader() {
  const { t } = useTranslation();

  return (
    <div className="flex items-center justify-between space-y-2">
      <h2 className="text-3xl font-bold tracking-tight">{t('settings.branches.assignmentTitle')}</h2>
    </div>
  );
}
