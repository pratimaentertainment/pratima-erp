'use client';

import React from 'react';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Film, Layers } from 'lucide-react';
import { useTranslation } from '@/providers/i18n-context';

export function PostProductionShell({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();

  return (
    <div className="flex-1 space-y-6 p-4 md:p-8 pt-6">
      <Tabs defaultValue="video-workbench" className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b pb-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">
              {t('postProduction.pageTitle')}
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              {t('postProduction.pageSubtitle')}
            </p>
          </div>
          <TabsList className="grid w-full sm:w-[440px] grid-cols-2 bg-muted/60 p-1">
            <TabsTrigger
              value="video-workbench"
              className="text-xs flex items-center gap-2 font-semibold data-[state=active]:bg-background data-[state=active]:shadow-xs"
            >
              <Film className="h-3.5 w-3.5 text-primary" />
              <span>{t('postProduction.tabVideoWorkbench')}</span>
            </TabsTrigger>
            <TabsTrigger
              value="project-milestones"
              className="text-xs flex items-center gap-2 font-semibold data-[state=active]:bg-background data-[state=active]:shadow-xs"
            >
              <Layers className="h-3.5 w-3.5 text-primary" />
              <span>{t('postProduction.tabProjectMilestones')}</span>
            </TabsTrigger>
          </TabsList>
        </div>

        {children}
      </Tabs>
    </div>
  );
}
