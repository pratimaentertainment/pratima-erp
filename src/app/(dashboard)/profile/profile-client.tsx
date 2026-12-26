'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useTranslation } from '@/providers/i18n-context';

export interface ProfileClientProps {
  user: {
    name: string;
    email: string;
    phone: string | null;
    roleLabel: string;
  } | null;
}

export function ProfileClient({ user }: ProfileClientProps) {
  const { t } = useTranslation();

  if (!user) {
    return <div>{t('profile.notFound')}</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight">{t('topbar.myProfile')}</h1>
        <p className="text-muted-foreground">{t('profile.pageSubtitle')}</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t('profile.personalInfoTitle')}</CardTitle>
            <CardDescription>{t('profile.personalInfoDesc')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="grid grid-cols-3 gap-4 border-b py-3 text-sm">
              <div className="font-medium text-muted-foreground">{t('profile.labelName')}</div>
              <div className="col-span-2 font-medium">{user.name}</div>
            </div>
            <div className="grid grid-cols-3 gap-4 border-b py-3 text-sm">
              <div className="font-medium text-muted-foreground">{t('common.email')}</div>
              <div className="col-span-2 font-medium">{user.email}</div>
            </div>
            <div className="grid grid-cols-3 gap-4 border-b py-3 text-sm">
              <div className="font-medium text-muted-foreground">{t('common.phone')}</div>
              <div className="col-span-2 font-medium">{user.phone || 'N/A'}</div>
            </div>
            <div className="grid grid-cols-3 gap-4 py-3 text-sm">
              <div className="font-medium text-muted-foreground">{t('profile.labelRole')}</div>
              <div className="col-span-2 font-medium capitalize">{user.roleLabel}</div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
