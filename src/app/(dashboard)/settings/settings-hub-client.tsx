'use client';

import Link from 'next/link';
import {
  Building2,
  Network,
  Users,
  FileText,
  Cloud,
  Share2,
  CreditCard,
  ShieldCheck,
  Sparkles,
  Database,
  Landmark,
} from 'lucide-react';
import { useTranslation } from '@/providers/i18n-context';

export function SettingsHubClient() {
  const { t } = useTranslation();

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight">{t('nav.settings')}</h1>
        <p className="text-muted-foreground mt-2">{t('settings.hub.subtitle')}</p>
      </div>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        <Link
          href="/settings/payments"
          className="flex flex-col gap-3 p-6 border rounded-xl hover:border-primary hover:shadow-sm transition-all bg-card text-card-foreground group border-emerald-500/30 ring-1 ring-emerald-500/10"
        >
          <div className="p-3 bg-emerald-500/10 w-fit rounded-lg group-hover:bg-emerald-500/20 transition-colors">
            <Landmark className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-semibold">{t('settings.hub.bankUpiTitle')}</h2>
              <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 rounded shrink-0">
                {t('settings.hub.clientReceivingBadge')}
              </span>
            </div>
            <p className="text-sm text-muted-foreground mt-1">{t('settings.hub.bankUpiDesc')}</p>
          </div>
        </Link>

        <Link
          href="/settings/billing"
          className="flex flex-col gap-3 p-6 border rounded-xl hover:border-primary hover:shadow-sm transition-all bg-card text-card-foreground group border-primary/40 ring-1 ring-primary/20"
        >
          <div className="p-3 bg-primary/10 w-fit rounded-lg group-hover:bg-primary/20 transition-colors">
            <CreditCard className="w-6 h-6 text-primary" />
          </div>
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-semibold">{t('settings.hub.saasBillingTitle')}</h2>
              <span className="text-[10px] font-bold uppercase tracking-wider bg-primary/10 text-primary px-2 py-0.5 rounded shrink-0">
                {t('settings.hub.razorpayBadge')}
              </span>
            </div>
            <p className="text-sm text-muted-foreground mt-1">{t('settings.hub.saasBillingDesc')}</p>
          </div>
        </Link>

        <Link
          href="/profile/security"
          className="flex flex-col gap-3 p-6 border rounded-xl hover:border-primary hover:shadow-sm transition-all bg-card text-card-foreground group border-emerald-500/30 ring-1 ring-emerald-500/10"
        >
          <div className="p-3 bg-emerald-500/10 w-fit rounded-lg group-hover:bg-emerald-500/20 transition-colors">
            <ShieldCheck className="w-6 h-6 text-emerald-500" />
          </div>
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-semibold">{t('settings.hub.loginSecurityTitle')}</h2>
              <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-500 px-2 py-0.5 rounded shrink-0">
                {t('settings.hub.verified2faBadge')}
              </span>
            </div>
            <p className="text-sm text-muted-foreground mt-1">{t('settings.hub.loginSecurityDesc')}</p>
          </div>
        </Link>

        <Link
          href="/settings/tenant"
          className="flex flex-col gap-3 p-6 border rounded-xl hover:border-primary hover:shadow-sm transition-all bg-card text-card-foreground group"
        >
          <div className="p-3 bg-primary/10 w-fit rounded-lg group-hover:bg-primary/20 transition-colors">
            <Building2 className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h2 className="text-xl font-semibold">{t('settings.hub.studioProfileTitle')}</h2>
            <p className="text-sm text-muted-foreground mt-1">{t('settings.hub.studioProfileDesc')}</p>
          </div>
        </Link>

        <Link
          href="/settings/storefront"
          className="flex flex-col gap-3 p-6 border rounded-xl hover:border-primary hover:shadow-sm transition-all bg-card text-card-foreground group border-amber-500/30 ring-1 ring-amber-500/10"
        >
          <div className="p-3 bg-amber-500/10 w-fit rounded-lg group-hover:bg-amber-500/20 transition-colors">
            <Sparkles className="w-6 h-6 text-amber-500" />
          </div>
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-semibold">{t('settings.hub.storefrontManagerTitle')}</h2>
              <span className="text-[10px] font-bold uppercase tracking-wider bg-amber-500/10 text-amber-600 dark:text-amber-400 px-2 py-0.5 rounded shrink-0">
                {t('settings.hub.themesOgBadge')}
              </span>
            </div>
            <p className="text-sm text-muted-foreground mt-1">{t('settings.hub.storefrontManagerDesc')}</p>
          </div>
        </Link>

        <Link
          href="/settings/branches"
          className="flex flex-col gap-3 p-6 border rounded-xl hover:border-primary hover:shadow-sm transition-all bg-card text-card-foreground group"
        >
          <div className="p-3 bg-primary/10 w-fit rounded-lg group-hover:bg-primary/20 transition-colors">
            <Network className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h2 className="text-xl font-semibold">{t('settings.hub.branchesTitle')}</h2>
            <p className="text-sm text-muted-foreground mt-1">{t('settings.hub.branchesDesc')}</p>
          </div>
        </Link>

        <Link
          href="/settings/team"
          className="flex flex-col gap-3 p-6 border rounded-xl hover:border-primary hover:shadow-sm transition-all bg-card text-card-foreground group"
        >
          <div className="p-3 bg-primary/10 w-fit rounded-lg group-hover:bg-primary/20 transition-colors">
            <Users className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h2 className="text-xl font-semibold">{t('settings.hub.teamRosterTitle')}</h2>
            <p className="text-sm text-muted-foreground mt-1">{t('settings.hub.teamRosterDesc')}</p>
          </div>
        </Link>

        <Link
          href="/settings/roles"
          className="flex flex-col gap-3 p-6 border rounded-xl hover:border-primary hover:shadow-sm transition-all bg-card text-card-foreground group"
        >
          <div className="p-3 bg-primary/10 w-fit rounded-lg group-hover:bg-primary/20 transition-colors">
            <ShieldCheck className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h2 className="text-xl font-semibold">{t('settings.hub.rolesPermissionsTitle')}</h2>
            <p className="text-sm text-muted-foreground mt-1">{t('settings.hub.rolesPermissionsDesc')}</p>
          </div>
        </Link>

        <Link
          href="/settings/agreements"
          className="flex flex-col gap-3 p-6 border rounded-xl hover:border-primary hover:shadow-sm transition-all bg-card text-card-foreground group"
        >
          <div className="p-3 bg-primary/10 w-fit rounded-lg group-hover:bg-primary/20 transition-colors">
            <FileText className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h2 className="text-xl font-semibold">{t('settings.hub.contractTemplatesTitle')}</h2>
            <p className="text-sm text-muted-foreground mt-1">{t('settings.hub.contractTemplatesDesc')}</p>
          </div>
        </Link>

        <Link
          href="/settings/storage"
          className="flex flex-col gap-3 p-6 border rounded-xl hover:border-primary hover:shadow-sm transition-all bg-card text-card-foreground group"
        >
          <div className="p-3 bg-primary/10 w-fit rounded-lg group-hover:bg-primary/20 transition-colors">
            <Cloud className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h2 className="text-xl font-semibold">{t('settings.hub.cloudStorageTitle')}</h2>
            <p className="text-sm text-muted-foreground mt-1">{t('settings.hub.cloudStorageDesc')}</p>
          </div>
        </Link>

        <Link
          href="/settings/integrations"
          className="flex flex-col gap-3 p-6 border rounded-xl hover:border-primary hover:shadow-sm transition-all bg-card text-card-foreground group"
        >
          <div className="p-3 bg-primary/10 w-fit rounded-lg group-hover:bg-primary/20 transition-colors">
            <Share2 className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h2 className="text-xl font-semibold">{t('settings.hub.leadIntegrationsTitle')}</h2>
            <p className="text-sm text-muted-foreground mt-1">{t('settings.hub.leadIntegrationsDesc')}</p>
          </div>
        </Link>

        <Link
          href="/masters"
          className="flex flex-col gap-3 p-6 border rounded-xl hover:border-primary hover:shadow-sm transition-all bg-card text-card-foreground group"
        >
          <div className="p-3 bg-primary/10 w-fit rounded-lg group-hover:bg-primary/20 transition-colors">
            <Database className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h2 className="text-xl font-semibold">{t('settings.hub.masterDataTitle')}</h2>
            <p className="text-sm text-muted-foreground mt-1">{t('settings.hub.masterDataDesc')}</p>
          </div>
        </Link>
      </div>
    </div>
  );
}
