'use client';

import { useTranslation } from '@/providers/i18n-context';

export function MasterEntityHeader({
  entity,
  fallbackTitle,
}: {
  entity: string;
  fallbackTitle: string;
}) {
  const { t } = useTranslation();
  const key = `masters.entities.${entity}`;
  const translated = t(key);
  const title = translated === key ? fallbackTitle : translated;

  return (
    <div>
      <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      <p className="text-muted-foreground mt-2">
        {t('masters.cardDesc', { title: title.toLowerCase() })}
      </p>
    </div>
  );
}
