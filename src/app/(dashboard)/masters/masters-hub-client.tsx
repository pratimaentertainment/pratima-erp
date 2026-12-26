'use client';

import Link from 'next/link';
import { Settings2 } from 'lucide-react';
import { MASTER_CONFIGS } from '@/lib/master-config';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useTranslation } from '@/providers/i18n-context';

export function MastersHubClient() {
  const { t } = useTranslation();
  const masters = Object.values(MASTER_CONFIGS);

  const getMasterTitle = (entity: string, fallback: string) => {
    const key = `masters.entities.${entity}`;
    const translated = t(key);
    return translated === key ? fallback : translated;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{t('masters.pageTitle')}</h1>
        <p className="text-muted-foreground mt-2">{t('masters.pageSubtitle')}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {masters.map((master) => {
          const localizedTitle = getMasterTitle(master.entity, master.title);
          return (
            <Link key={master.entity} href={`/masters/${master.entity}`}>
              <Card className="hover:border-primary transition-colors cursor-pointer h-full">
                <CardHeader className="flex flex-row items-center gap-4">
                  <div className="bg-primary/10 p-3 rounded-md">
                    <Settings2 className="w-6 h-6 text-primary" />
                  </div>
                  <div>
                    <CardTitle className="text-xl">{localizedTitle}</CardTitle>
                  </div>
                </CardHeader>
                <CardContent>
                  <CardDescription>
                    {t('masters.cardDesc', { title: localizedTitle.toLowerCase() })}
                  </CardDescription>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
