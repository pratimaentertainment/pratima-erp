'use client';

import * as React from 'react';
import {
  generateIntegrationKeyAction,
  revokeIntegrationKeyAction,
  toggleIntegrationStatusAction,
  updateIntegrationMetadataAction,
} from '@/actions/integration.actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import {
  Copy,
  Check,
  RefreshCw,
  Trash2,
  Code2,
  Eye,
  EyeOff,
  Sparkles,
  Zap,
  ShieldCheck,
  Settings,
  ShieldAlert,
  Sliders,
  Lock,
  Key,
  Link2,
  MessageCircle,
  ExternalLink,
} from 'lucide-react';
import Link from 'next/link';
import { IntegrationProvider } from '@prisma/client';
import { useTranslation } from '@/providers/i18n-context';

interface IntegrationRecord {
  id: string;
  tenantId: string;
  provider: IntegrationProvider;
  apiKey: string;
  name: string | null;
  isActive: boolean;
  metadata?: any;
  createdAt: string | Date;
  updatedAt: string | Date;
}

interface ProviderCardMeta {
  provider: IntegrationProvider;
  titleKey:
    | 'settings.integrations.providers.FACEBOOK_title'
    | 'settings.integrations.providers.GOOGLE_title'
    | 'settings.integrations.providers.ZAPIER_title'
    | 'settings.integrations.providers.PABBLY_title'
    | 'settings.integrations.providers.CUSTOM_title';
  categoryKey:
    | 'settings.integrations.providers.FACEBOOK_category'
    | 'settings.integrations.providers.GOOGLE_category'
    | 'settings.integrations.providers.ZAPIER_category'
    | 'settings.integrations.providers.PABBLY_category'
    | 'settings.integrations.providers.CUSTOM_category';
  descKey:
    | 'settings.integrations.providers.FACEBOOK_desc'
    | 'settings.integrations.providers.GOOGLE_desc'
    | 'settings.integrations.providers.ZAPIER_desc'
    | 'settings.integrations.providers.PABBLY_desc'
    | 'settings.integrations.providers.CUSTOM_desc';
  accentBg: string;
  accentBorder: string;
  accentText: string;
  badgeBg: string;
  icon: string;
}

const PROVIDER_METAS: ProviderCardMeta[] = [
  {
    provider: 'FACEBOOK',
    titleKey: 'settings.integrations.providers.FACEBOOK_title',
    categoryKey: 'settings.integrations.providers.FACEBOOK_category',
    descKey: 'settings.integrations.providers.FACEBOOK_desc',
    accentBg: 'bg-blue-600/10 dark:bg-blue-600/20',
    accentBorder: 'border-blue-500/30',
    accentText: 'text-blue-600 dark:text-blue-400',
    badgeBg: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
    icon: '♾️',
  },
  {
    provider: 'GOOGLE',
    titleKey: 'settings.integrations.providers.GOOGLE_title',
    categoryKey: 'settings.integrations.providers.GOOGLE_category',
    descKey: 'settings.integrations.providers.GOOGLE_desc',
    accentBg: 'bg-emerald-600/10 dark:bg-emerald-600/20',
    accentBorder: 'border-emerald-500/30',
    accentText: 'text-emerald-600 dark:text-emerald-400',
    badgeBg: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
    icon: '🎯',
  },
  {
    provider: 'ZAPIER',
    titleKey: 'settings.integrations.providers.ZAPIER_title',
    categoryKey: 'settings.integrations.providers.ZAPIER_category',
    descKey: 'settings.integrations.providers.ZAPIER_desc',
    accentBg: 'bg-orange-600/10 dark:bg-orange-600/20',
    accentBorder: 'border-orange-500/30',
    accentText: 'text-orange-600 dark:text-orange-400',
    badgeBg: 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300',
    icon: '⚡',
  },
  {
    provider: 'PABBLY',
    titleKey: 'settings.integrations.providers.PABBLY_title',
    categoryKey: 'settings.integrations.providers.PABBLY_category',
    descKey: 'settings.integrations.providers.PABBLY_desc',
    accentBg: 'bg-purple-600/10 dark:bg-purple-600/20',
    accentBorder: 'border-purple-500/30',
    accentText: 'text-purple-600 dark:text-purple-400',
    badgeBg: 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300',
    icon: '🔄',
  },
  {
    provider: 'CUSTOM',
    titleKey: 'settings.integrations.providers.CUSTOM_title',
    categoryKey: 'settings.integrations.providers.CUSTOM_category',
    descKey: 'settings.integrations.providers.CUSTOM_desc',
    accentBg: 'bg-slate-600/10 dark:bg-slate-600/20',
    accentBorder: 'border-slate-500/30',
    accentText: 'text-slate-700 dark:text-slate-300',
    badgeBg: 'bg-slate-100 text-slate-800 dark:bg-slate-900 dark:text-slate-300',
    icon: '🌐',
  },
];

export function IntegrationClient({
  initialIntegrations,
  appUrl,
  tenantSlug = '',
  tenantName = 'Our Studio',
}: {
  initialIntegrations: IntegrationRecord[];
  appUrl: string;
  tenantSlug?: string;
  tenantName?: string;
}) {
  const { t } = useTranslation();
  const [integrations, setIntegrations] = React.useState<IntegrationRecord[]>(initialIntegrations);
  const [loadingProvider, setLoadingProvider] = React.useState<string | null>(null);
  const [revealedKeys, setRevealedKeys] = React.useState<Record<string, boolean>>({});
  const [copiedKeyId, setCopiedKeyId] = React.useState<string | null>(null);
  const [copiedUrlId, setCopiedUrlId] = React.useState<string | null>(null);
  const [copiedAdChannel, setCopiedAdChannel] = React.useState<string | null>(null);
  const [copiedAgencyGuide, setCopiedAgencyGuide] = React.useState(false);

  // Sample Payload Dialog State
  const [sampleModalIntegration, setSampleModalIntegration] = React.useState<IntegrationRecord | null>(null);

  // Meta Credentials Configuration Modal State
  const [metaConfigModalIntegration, setMetaConfigModalIntegration] = React.useState<IntegrationRecord | null>(null);
  const [metaAppSecret, setMetaAppSecret] = React.useState('');
  const [metaVerifyToken, setMetaVerifyToken] = React.useState('');
  const [metaPageAccessToken, setMetaPageAccessToken] = React.useState('');
  const [metaPageId, setMetaPageId] = React.useState('');
  const [isSecretRevealed, setIsSecretRevealed] = React.useState(false);
  const [isTokenRevealed, setIsTokenRevealed] = React.useState(false);
  const [isSavingMetaConfig, setIsSavingMetaConfig] = React.useState(false);

  // Compute lookup map by provider
  const integrationMap = React.useMemo(() => {
    const map = new Map<IntegrationProvider, IntegrationRecord>();
    integrations.forEach((item) => {
      map.set(item.provider, item);
    });
    return map;
  }, [integrations]);

  const handleConnect = async (provider: IntegrationProvider) => {
    setLoadingProvider(provider);
    try {
      const res = await generateIntegrationKeyAction(provider);
      if (res.success) {
        toast.success(
          res.message || t('settings.integrations.toastConnectedProvider', { provider })
        );
        if (res.data) {
          setIntegrations((prev) => {
            const filtered = prev.filter((i) => i.provider !== provider);
            return [res.data, ...filtered];
          });
        }
      } else {
        toast.error(res.error || t('settings.integrations.toastGenKeyFailed'));
      }
    } catch (err: any) {
      toast.error(err.message || t('hr.toastUnexpectedErr'));
    } finally {
      setLoadingProvider(null);
    }
  };

  const handleRevoke = async (id: string, providerName: string) => {
    if (
      !confirm(
        t('settings.integrations.confirmDisconnectText', { provider: providerName })
      )
    ) {
      return;
    }

    setLoadingProvider(id);
    try {
      const res = await revokeIntegrationKeyAction(id);
      if (res.success) {
        toast.success(t('settings.integrations.toastDisconnectedProvider', { provider: providerName }));
        setIntegrations((prev) => prev.filter((i) => i.id !== id));
      } else {
        toast.error(res.error || t('settings.integrations.toastRevokeFailed'));
      }
    } catch (err: any) {
      toast.error(err.message || t('hr.toastUnexpectedErr'));
    } finally {
      setLoadingProvider(null);
    }
  };

  const handleToggle = async (id: string, currentActive: boolean) => {
    try {
      const nextActive = !currentActive;
      const res = await toggleIntegrationStatusAction(id, nextActive);
      if (res.success) {
        toast.success(
          res.message ||
            t('settings.integrations.toastStatusUpdated', {
              status: nextActive
                ? t('settings.integrations.statusEnabled')
                : t('settings.integrations.statusPaused'),
            })
        );
        setIntegrations((prev) => prev.map((i) => (i.id === id ? { ...i, isActive: nextActive } : i)));
      } else {
        toast.error(res.error || t('settings.integrations.toastStatusUpdateFailed'));
      }
    } catch (err: any) {
      toast.error(err.message || t('hr.toastUnexpectedErr'));
    }
  };

  const copyToClipboard = (text: string, type: 'key' | 'url', id: string) => {
    navigator.clipboard.writeText(text);
    if (type === 'key') {
      setCopiedKeyId(id);
      setTimeout(() => setCopiedKeyId(null), 2000);
      toast.success(t('settings.integrations.toastKeyCopied'));
    } else {
      setCopiedUrlId(id);
      setTimeout(() => setCopiedUrlId(null), 2000);
      toast.success(t('settings.integrations.toastUrlCopied'));
    }
  };

  const toggleKeyVisibility = (id: string) => {
    setRevealedKeys((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleOpenMetaConfigModal = (integration: IntegrationRecord) => {
    const meta = (integration.metadata as Record<string, any>) || {};
    setMetaConfigModalIntegration(integration);
    setMetaAppSecret(meta.appSecret || '');
    setMetaVerifyToken(meta.verifyToken || integration.apiKey || '');
    setMetaPageAccessToken(meta.pageAccessToken || '');
    setMetaPageId(meta.pageId || '');
  };

  const normalizedBaseUrl = appUrl.replace(/\/+$/, '');
  const adLinks = React.useMemo(() => {
    if (!tenantSlug) return [];
    return [
      {
        id: 'INSTAGRAM',
        label: t('settings.integrations.adLinkInstagram'),
        badge: 'Instagram',
        url: `${normalizedBaseUrl}/${tenantSlug}?source=INSTAGRAM`,
      },
      {
        id: 'FACEBOOK',
        label: t('settings.integrations.adLinkFacebook'),
        badge: 'Facebook',
        url: `${normalizedBaseUrl}/${tenantSlug}?source=FACEBOOK`,
      },
      {
        id: 'GOOGLE_ADS',
        label: t('settings.integrations.adLinkGoogle'),
        badge: 'Google Ads',
        url: `${normalizedBaseUrl}/${tenantSlug}?source=GOOGLE_ADS`,
      },
    ];
  }, [normalizedBaseUrl, tenantSlug, t]);

  const handleCopyAdLink = (id: string, url: string, label: string) => {
    navigator.clipboard.writeText(url);
    setCopiedAdChannel(id);
    setTimeout(() => setCopiedAdChannel(null), 2000);
    toast.success(t('settings.integrations.toastAdLinkCopied', { label }));
  };

  const handleCopyAgencyGuide = () => {
    const metaIntegration = integrationMap.get('FACEBOOK');
    const googleIntegration = integrationMap.get('GOOGLE');
    const customIntegration =
      integrationMap.get('CUSTOM') ||
      integrationMap.get('ZAPIER') ||
      integrationMap.get('PABBLY') ||
      googleIntegration;

    const universalWebhookUrl = customIntegration
      ? `${normalizedBaseUrl}/api/webhooks/inquiries?key=${customIntegration.apiKey}&source=${
          customIntegration.provider === 'GOOGLE' ? 'GOOGLE_ADS' : customIntegration.provider
        }`
      : `${normalizedBaseUrl}/api/webhooks/inquiries?key=<GENERATE_API_KEY_IN_SETTINGS>&source=GOOGLE_ADS`;

    const universalApiKey = customIntegration?.apiKey || '<GENERATE_API_KEY_IN_SETTINGS>';
    const googleWebhookUrl = googleIntegration
      ? `${normalizedBaseUrl}/api/webhooks/inquiries?key=${googleIntegration.apiKey}&source=GOOGLE_ADS`
      : universalWebhookUrl;
    const googleKey = googleIntegration?.apiKey || universalApiKey;

    const metaMeta = (metaIntegration?.metadata as Record<string, any>) || {};
    const metaWebhookUrl = metaIntegration
      ? `${normalizedBaseUrl}/api/webhooks/meta?key=${metaIntegration.apiKey}`
      : `${normalizedBaseUrl}/api/webhooks/meta?key=<CONNECT_META_INTEGRATION_IN_SETTINGS>`;
    const metaVerify = metaMeta.verifyToken || metaIntegration?.apiKey || '<CONNECT_META_INTEGRATION_IN_SETTINGS>';

    const guideLines = [
      `*FRAMIQ CRM Ad Integration Setup — ${tenantName}*`,
      ``,
      `*1. Zero-Setup Tracked Storefront Landing Links (Use in Instagram Bio / Ad CTAs):*`,
      ...(tenantSlug
        ? [
            `• Instagram Ads / Bio: ${normalizedBaseUrl}/${tenantSlug}?source=INSTAGRAM`,
            `• Facebook Ads / Page: ${normalizedBaseUrl}/${tenantSlug}?source=FACEBOOK`,
            `• Google Search Ads: ${normalizedBaseUrl}/${tenantSlug}?source=GOOGLE_ADS`,
          ]
        : [`• Set a Studio Slug in Settings > Tenant Profile to unlock tracked storefront URLs.`]),
      ``,
      `*2. Native Google Ads Lead Form Extension (Direct Webhook):*`,
      `• Webhook URL: ${googleWebhookUrl}`,
      `• Google Key (google_key): ${googleKey}`,
      `• Supports Google native \`user_column_data\` automatically.`,
      ``,
      `*3. Meta Lead Ads (Facebook & Instagram Instant Forms):*`,
      `• Callback URL: ${metaWebhookUrl}`,
      `• Verify Token: ${metaVerify}`,
      ``,
      `*4. Universal Webhook (Zapier / Pabbly / Make / Custom Landing Pages):*`,
      `• POST URL: ${universalWebhookUrl}`,
      `• Header: x-api-key: ${universalApiKey}`,
      `• Accepted JSON Fields: firstName, lastName, phone, whatsapp, email, eventType, eventDate, budgetRange, preferredContactTime, notes`,
    ];

    navigator.clipboard.writeText(guideLines.join('\n'));
    setCopiedAgencyGuide(true);
    setTimeout(() => setCopiedAgencyGuide(false), 2500);
    toast.success(t('settings.integrations.toastAgencyGuideCopied'));
  };

  const handleSaveMetaConfig = async () => {
    if (!metaConfigModalIntegration) return;
    setIsSavingMetaConfig(true);
    try {
      const res = await updateIntegrationMetadataAction(metaConfigModalIntegration.id, {
        appSecret: metaAppSecret.trim() || undefined,
        verifyToken: metaVerifyToken.trim() || undefined,
        pageAccessToken: metaPageAccessToken.trim() || undefined,
        pageId: metaPageId.trim() || undefined,
      });

      if (res.success) {
        toast.success(t('settings.integrations.toastMetaCredsSaved'));
        setIntegrations((prev) =>
          prev.map((i) => (i.id === metaConfigModalIntegration.id ? res.data : i))
        );
        setMetaConfigModalIntegration(null);
      } else {
        toast.error(res.error || t('settings.integrations.toastMetaCredsFailed'));
      }
    } catch (err: any) {
      toast.error(err.message || t('hr.toastUnexpectedErr'));
    } finally {
      setIsSavingMetaConfig(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Top Value Banner */}
      <div className="relative overflow-hidden rounded-2xl border bg-gradient-to-br from-card via-card to-primary/5 p-6 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t('settings.integrations.bannerBadge')}</span>
            </div>
            <h2 className="text-xl font-bold tracking-tight text-foreground font-heading">
              {t('settings.integrations.bannerTitle')}
            </h2>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {t('settings.integrations.bannerDesc')}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex flex-col items-center justify-center p-3 rounded-xl border bg-background/60 text-center min-w-[110px]">
              <span className="text-2xl font-black text-foreground">{integrations.length}</span>
              <span className="text-[11px] text-muted-foreground font-medium">{t('settings.integrations.configuredLabel')}</span>
            </div>
            <div className="flex flex-col items-center justify-center p-3 rounded-xl border bg-background/60 text-center min-w-[110px]">
              <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
                {integrations.filter((i) => i.isActive).length}
              </span>
              <span className="text-[11px] text-muted-foreground font-medium">{t('common.status.active')}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Paid Ads & Social Media Lead Capture (Non-Technical Setup) */}
      <Card className="border-primary/25 bg-card shadow-xs">
        <CardHeader className="pb-4 border-b">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                <Link2 className="w-3.5 h-3.5" />
                <span>{t('settings.integrations.zeroCodeBadge')}</span>
              </div>
              <CardTitle className="text-lg font-bold font-heading">
                {t('settings.integrations.paidAdsTitle')}
              </CardTitle>
              <CardDescription className="text-xs">
                {t('settings.integrations.paidAdsDesc')}
              </CardDescription>
            </div>

            <Button
              type="button"
              onClick={handleCopyAgencyGuide}
              className="gap-2 font-semibold text-xs shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {copiedAgencyGuide ? (
                <Check className="w-4 h-4" />
              ) : (
                <MessageCircle className="w-4 h-4" />
              )}
              <span>
                {copiedAgencyGuide ? t('settings.integrations.copiedGuideBtn') : t('settings.integrations.copyGuideBtn')}
              </span>
            </Button>
          </div>
        </CardHeader>

        <CardContent className="pt-5">
          {adLinks.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {adLinks.map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-xl border bg-muted/25 space-y-2.5 flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-foreground">{item.label}</span>
                    <Badge variant="outline" className="text-[10px] font-semibold">
                      ?source={item.id}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      readOnly
                      value={item.url}
                      className="font-mono text-[11px] h-8 bg-background text-muted-foreground"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleCopyAdLink(item.id, item.url, item.label)}
                      className="h-8 px-2.5 text-xs shrink-0 gap-1"
                    >
                      {copiedAdChannel === item.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedAdChannel === item.id ? t('settings.storage.copiedShortBtn') : t('settings.integrations.copyBtn')}</span>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-4 rounded-xl border border-dashed bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <span className="text-muted-foreground">
                {t('settings.integrations.noSlugHint')}
              </span>
              <Link
                href="/settings/tenant"
                className="inline-flex items-center gap-1 font-semibold text-primary hover:underline shrink-0"
              >
                <span>{t('settings.integrations.setStudioSlugLink')}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Integrations Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {PROVIDER_METAS.map((meta) => {
          const integration = integrationMap.get(meta.provider);
          const isConnected = !!integration;
          const isMeta = meta.provider === 'FACEBOOK';

          const webhookUrl = integration
            ? isMeta
              ? `${appUrl}/api/webhooks/meta?key=${integration.apiKey}`
              : `${appUrl}/api/webhooks/inquiries?key=${integration.apiKey}&source=${
                  meta.provider === 'GOOGLE' ? 'GOOGLE_ADS' : meta.provider
                }`
            : '';

          const isKeyRevealed = integration ? !!revealedKeys[integration.id] : false;
          const isLoading =
            loadingProvider === meta.provider || (integration && loadingProvider === integration.id);

          const metaConfig = (integration?.metadata as Record<string, any>) || {};
          const isMetaConfigured = Boolean(metaConfig.pageAccessToken && metaConfig.appSecret);

          return (
            <Card
              key={meta.provider}
              className={`flex flex-col justify-between transition-all duration-200 ${
                isConnected
                  ? 'border-border/80 shadow-xs hover:border-primary/40'
                  : 'border-dashed border-border hover:border-border/90'
              }`}
            >
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg shadow-xs border ${meta.accentBorder} ${meta.accentBg}`}
                    >
                      <span>{meta.icon}</span>
                    </div>
                    <div>
                      <CardTitle className="text-base font-bold font-heading">{t(meta.titleKey)}</CardTitle>
                      <CardDescription className="text-xs font-medium mt-0.5">
                        {t(meta.categoryKey)}
                      </CardDescription>
                    </div>
                  </div>

                  {/* Status Badge */}
                  {isConnected ? (
                    <Badge
                      variant="outline"
                      className={`text-[10px] font-semibold flex items-center gap-1 ${
                        integration.isActive
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20'
                          : 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          integration.isActive ? 'bg-emerald-500' : 'bg-amber-500'
                        }`}
                      />
                      <span>
                        {integration.isActive
                          ? t('common.status.active')
                          : t('settings.integrations.pausedBadge')}
                      </span>
                    </Badge>
                  ) : (
                    <Badge variant="secondary" className="text-[10px] text-muted-foreground">
                      {t('settings.integrations.availableBadge')}
                    </Badge>
                  )}
                </div>
              </CardHeader>

              <CardContent className="space-y-4 text-xs flex-1">
                <p className="text-muted-foreground leading-relaxed">{t(meta.descKey)}</p>

                {/* Connected View Details */}
                {isConnected && integration && (
                  <div className="space-y-3 pt-2 border-t">
                    {/* Meta Security Status Chips */}
                    {isMeta && (
                      <div className="flex flex-wrap items-center gap-1.5 py-1">
                        {metaConfig.appSecret ? (
                          <Badge
                            variant="outline"
                            className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20 text-[10px] gap-1"
                          >
                            <ShieldCheck className="w-3 h-3 text-emerald-600" />
                            <span>{t('settings.integrations.hmacActiveBadge')}</span>
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20 text-[10px] gap-1"
                          >
                            <ShieldAlert className="w-3 h-3 text-amber-600" />
                            <span>{t('settings.integrations.missingSecretBadge')}</span>
                          </Badge>
                        )}

                        {metaConfig.pageAccessToken ? (
                          <Badge
                            variant="outline"
                            className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20 text-[10px] gap-1"
                          >
                            <Zap className="w-3 h-3 text-emerald-600" />
                            <span>{t('settings.integrations.graphApiActiveBadge')}</span>
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20 text-[10px] gap-1"
                          >
                            <Key className="w-3 h-3 text-rose-600" />
                            <span>{t('settings.integrations.tokenRequiredBadge')}</span>
                          </Badge>
                        )}
                      </div>
                    )}

                    {/* Webhook Endpoint */}
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-semibold text-foreground mb-1">
                        <span>{t('settings.integrations.webhookCallbackLabel')}</span>
                        <button
                          type="button"
                          onClick={() => copyToClipboard(webhookUrl, 'url', integration.id)}
                          className="text-primary hover:underline flex items-center gap-1"
                        >
                          {copiedUrlId === integration.id ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>
                            {copiedUrlId === integration.id
                              ? t('settings.storage.copiedShortBtn')
                              : t('settings.integrations.copyUrlBtn')}
                          </span>
                        </button>
                      </div>
                      <div className="relative">
                        <Input
                          readOnly
                          value={webhookUrl}
                          className="font-mono text-[11px] h-8 pr-8 bg-muted/40 text-muted-foreground"
                        />
                      </div>
                    </div>

                    {/* API Key / Verify Token */}
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-semibold text-foreground mb-1">
                        <span>
                          {isMeta
                            ? t('settings.integrations.verifyTokenKeyLabel')
                            : t('settings.integrations.secretApiKeyLabel')}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => toggleKeyVisibility(integration.id)}
                            className="text-muted-foreground hover:text-foreground flex items-center gap-0.5"
                          >
                            {isKeyRevealed ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            <span>
                              {isKeyRevealed
                                ? t('settings.storage.hideBtn')
                                : t('settings.integrations.revealBtn')}
                            </span>
                          </button>
                          <span>•</span>
                          <button
                            type="button"
                            onClick={() =>
                              copyToClipboard(
                                isMeta && metaConfig.verifyToken ? metaConfig.verifyToken : integration.apiKey,
                                'key',
                                integration.id
                              )
                            }
                            className="text-primary hover:underline flex items-center gap-1"
                          >
                            {copiedKeyId === integration.id ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>
                              {copiedKeyId === integration.id
                                ? t('settings.storage.copiedShortBtn')
                                : t('settings.integrations.copyBtn')}
                            </span>
                          </button>
                        </div>
                      </div>
                      <Input
                        readOnly
                        type={isKeyRevealed ? 'text' : 'password'}
                        value={isMeta && metaConfig.verifyToken ? metaConfig.verifyToken : integration.apiKey}
                        className="font-mono text-[11px] h-8 bg-muted/40 text-muted-foreground"
                      />
                    </div>

                    {/* Active toggle, Inspect, and Meta Configuration */}
                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={integration.isActive}
                          onCheckedChange={() => handleToggle(integration.id, integration.isActive)}
                          id={`switch-${integration.id}`}
                        />
                        <label
                          htmlFor={`switch-${integration.id}`}
                          className="text-[11px] text-muted-foreground cursor-pointer font-medium"
                        >
                          {integration.isActive
                            ? t('settings.integrations.receivingLeadsLabel')
                            : t('settings.integrations.pausedBadge')}
                        </label>
                      </div>

                      <div className="flex items-center gap-1">
                        {isMeta && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenMetaConfigModal(integration)}
                            className="h-7 text-[11px] px-2 text-foreground hover:bg-muted gap-1"
                            title={t('settings.integrations.metaModalTitle')}
                          >
                            <Sliders className="w-3 h-3 text-primary" />
                            <span>{t('settings.integrations.credentialsBtn')}</span>
                          </Button>
                        )}

                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setSampleModalIntegration(integration)}
                          className="h-7 text-[11px] px-2 text-primary font-medium hover:bg-primary/10 gap-1"
                        >
                          <Code2 className="w-3 h-3" />
                          <span>{t('settings.integrations.inspectBtn')}</span>
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>

              <CardFooter className="pt-3 border-t bg-muted/10 flex items-center justify-between">
                {isConnected && integration ? (
                  <>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleConnect(meta.provider)}
                      disabled={Boolean(isLoading)}
                      className="h-8 text-xs text-muted-foreground hover:text-foreground gap-1.5"
                      title={t('settings.integrations.rotateKeyBtn')}
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                      <span>{t('settings.integrations.rotateKeyBtn')}</span>
                    </Button>

                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRevoke(integration.id, t(meta.titleKey))}
                      disabled={Boolean(isLoading)}
                      className="h-8 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t('settings.integrations.disconnectBtn')}</span>
                    </Button>
                  </>
                ) : (
                  <Button
                    onClick={() => handleConnect(meta.provider)}
                    disabled={Boolean(isLoading)}
                    className="w-full h-8 text-xs font-semibold gap-1.5"
                  >
                    {isLoading ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Zap className="w-3.5 h-3.5" />
                    )}
                    <span>{t('settings.integrations.connectSetupBtn')}</span>
                  </Button>
                )}
              </CardFooter>
            </Card>
          );
        })}
      </div>

      {/* Meta Credentials Setup Modal */}
      {metaConfigModalIntegration && (
        <Dialog
          open={Boolean(metaConfigModalIntegration)}
          onOpenChange={(open) => !open && setMetaConfigModalIntegration(null)}
        >
          <DialogContent className="max-w-lg p-6">
            <DialogHeader>
              <DialogTitle className="text-base font-bold flex items-center gap-2">
                <Sliders className="w-4 h-4 text-primary" />
                <span>{t('settings.integrations.metaModalTitle')}</span>
              </DialogTitle>
              <DialogDescription className="text-xs">
                {t('settings.integrations.metaModalDesc')}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2 text-xs">
              {/* Webhook Callback URL display */}
              <div className="p-3 bg-muted/40 rounded-lg space-y-1">
                <span className="font-semibold text-foreground">{t('settings.integrations.callbackUrlMetaLabel')}</span>
                <p className="font-mono text-[11px] text-primary break-all">
                  {appUrl}/api/webhooks/meta?key={metaConfigModalIntegration.apiKey}
                </p>
              </div>

              {/* Verify Token */}
              <div className="space-y-1.5">
                <label className="font-semibold text-foreground flex items-center justify-between">
                  <span>{t('settings.integrations.verifyTokenLabel')}</span>
                  <span className="text-[10px] text-muted-foreground">{t('settings.integrations.verifyTokenHint')}</span>
                </label>
                <Input
                  value={metaVerifyToken}
                  onChange={(e) => setMetaVerifyToken(e.target.value)}
                  placeholder="e.g. my_meta_verify_token"
                  className="font-mono text-xs h-9"
                />
              </div>

              {/* Meta App Secret */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-foreground flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('settings.integrations.appSecretLabel')}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsSecretRevealed(!isSecretRevealed)}
                    className="text-[11px] text-primary hover:underline flex items-center gap-1"
                  >
                    {isSecretRevealed ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    <span>
                      {isSecretRevealed ? t('settings.storage.hideBtn') : t('settings.integrations.revealBtn')}
                    </span>
                  </button>
                </div>
                <Input
                  type={isSecretRevealed ? 'text' : 'password'}
                  value={metaAppSecret}
                  onChange={(e) => setMetaAppSecret(e.target.value)}
                  placeholder={t('settings.integrations.appSecretPlaceholder')}
                  className="font-mono text-xs h-9"
                />
                <p className="text-[10px] text-muted-foreground">
                  {t('settings.integrations.appSecretHint')}
                </p>
              </div>

              {/* Page Access Token */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-foreground flex items-center gap-1">
                    <Key className="w-3.5 h-3.5 text-muted-foreground" />
                    <span>{t('settings.integrations.pageTokenLabel')}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsTokenRevealed(!isTokenRevealed)}
                    className="text-[11px] text-primary hover:underline flex items-center gap-1"
                  >
                    {isTokenRevealed ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    <span>
                      {isTokenRevealed ? t('settings.storage.hideBtn') : t('settings.integrations.revealBtn')}
                    </span>
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={metaPageAccessToken}
                  onChange={(e) => setMetaPageAccessToken(e.target.value)}
                  placeholder={t('settings.integrations.pageTokenPlaceholder')}
                  className="w-full p-2.5 rounded-lg border border-border bg-background font-mono text-[11px] text-foreground focus:outline-none focus:ring-2 focus:ring-primary leading-tight resize-none"
                />
                <p className="text-[10px] text-muted-foreground">
                  {t('settings.integrations.pageTokenHint')}
                </p>
              </div>

              {/* Optional Page ID */}
              <div className="space-y-1.5">
                <label className="font-semibold text-foreground flex items-center justify-between">
                  <span>{t('settings.integrations.pageIdLabel')}</span>
                  <span className="text-[10px] text-muted-foreground">{t('settings.integrations.pageIdHint')}</span>
                </label>
                <Input
                  value={metaPageId}
                  onChange={(e) => setMetaPageId(e.target.value)}
                  placeholder={t('settings.integrations.pageIdPlaceholder')}
                  className="font-mono text-xs h-9"
                />
              </div>
            </div>

            <DialogFooter className="flex sm:justify-between items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setMetaConfigModalIntegration(null)}
                disabled={isSavingMetaConfig}
              >
                {t('common.cancel')}
              </Button>
              <Button
                size="sm"
                onClick={handleSaveMetaConfig}
                disabled={isSavingMetaConfig}
                className="gap-1.5"
              >
                {isSavingMetaConfig ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5" />
                )}
                <span>{t('settings.integrations.saveCredentialsBtn')}</span>
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Developer Sample Payload & Testing Modal */}
      {sampleModalIntegration && (
        <Dialog open={!!sampleModalIntegration} onOpenChange={() => setSampleModalIntegration(null)}>
          <DialogContent className="max-w-xl">
            <DialogHeader>
              <DialogTitle className="text-base font-bold flex items-center gap-2">
                <Code2 className="w-4 h-4 text-primary" />
                <span>
                  {t('settings.integrations.sampleModalTitle', {
                    provider:
                      sampleModalIntegration.provider === 'FACEBOOK'
                        ? 'Unified Meta'
                        : sampleModalIntegration.provider,
                  })}
                </span>
              </DialogTitle>
              <DialogDescription className="text-xs">
                {sampleModalIntegration.provider === 'FACEBOOK'
                  ? t('settings.integrations.sampleModalMetaDesc')
                  : t('settings.integrations.sampleModalWebhookDesc')}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2 text-xs">
              {sampleModalIntegration.provider === 'FACEBOOK' ? (
                <>
                  <div className="space-y-1">
                    <span className="font-semibold text-foreground">{t('settings.integrations.metaHandshakeTitle')}</span>
                    <pre className="p-3 bg-slate-900 text-slate-100 rounded-lg overflow-x-auto text-[11px] font-mono leading-relaxed">
{`${appUrl}/api/webhooks/meta?key=${sampleModalIntegration.apiKey}`}
                    </pre>
                  </div>

                  <div className="space-y-1">
                    <span className="font-semibold text-foreground">{t('settings.integrations.sampleRtuTitle')}</span>
                    <pre className="p-3 bg-slate-900 text-slate-100 rounded-lg overflow-x-auto text-[11px] font-mono leading-relaxed">
{`{
  "object": "page",
  "entry": [
    {
      "id": "100234567890",
      "time": 1731557000,
      "changes": [
        {
          "field": "leadgen",
          "value": {
            "ad_id": "120210000000",
            "form_id": "893120000000",
            "leadgen_id": "774920000000",
            "created_time": 1731556990,
            "page_id": "100234567890"
          }
        }
      ]
    }
  ]
}`}
                    </pre>
                  </div>
                </>
              ) : (
                <div className="space-y-1">
                  <div className="flex items-center justify-between font-semibold">
                    <span>{t('settings.integrations.curlCommandLabel')}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const curl =
                          sampleModalIntegration.provider === 'GOOGLE'
                            ? `curl -X POST "${appUrl}/api/webhooks/inquiries?key=${sampleModalIntegration.apiKey}&source=GOOGLE_ADS" \\
  -H "Content-Type: application/json" \\
  -d '{
    "google_key": "${sampleModalIntegration.apiKey}",
    "lead_id": "TeSt-12345",
    "campaign_id": 99887766,
    "user_column_data": [
      { "column_id": "FIRST_NAME", "string_value": "Ananya" },
      { "column_id": "LAST_NAME", "string_value": "Sharma" },
      { "column_id": "PHONE_NUMBER", "string_value": "+919876543210" },
      { "column_id": "EMAIL", "string_value": "ananya@example.com" },
      { "column_id": "EVENT_DATE", "string_value": "2026-11-20" },
      { "column_id": "BUDGET", "string_value": "₹1,50,000 - ₹3,00,000" }
    ]
  }'`
                            : `curl -X POST "${appUrl}/api/webhooks/inquiries?key=${sampleModalIntegration.apiKey}&source=${sampleModalIntegration.provider}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "firstName": "Ananya",
    "lastName": "Sharma",
    "phone": "+91 98765 43210",
    "whatsapp": "+91 98765 43210",
    "email": "ananya@example.com",
    "eventDate": "2026-11-20",
    "eventType": "Wedding",
    "preferredContactTime": "Evening (5 PM - 8 PM)",
    "budgetRange": "₹1,50,000 - ₹3,00,000",
    "notes": "3-day destination wedding in Udaipur."
  }'`;
                        navigator.clipboard.writeText(curl);
                        toast.success(t('settings.integrations.toastCurlCopied'));
                      }}
                      className="text-primary hover:underline flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      <span>{t('settings.integrations.copyCurlBtn')}</span>
                    </button>
                  </div>
                  <pre className="p-3 bg-slate-900 text-slate-100 rounded-lg overflow-x-auto text-[11px] font-mono leading-relaxed">
{sampleModalIntegration.provider === 'GOOGLE'
  ? `curl -X POST "${appUrl}/api/webhooks/inquiries?key=${sampleModalIntegration.apiKey}&source=GOOGLE_ADS" \\
  -H "Content-Type: application/json" \\
  -d '{
    "google_key": "${sampleModalIntegration.apiKey}",
    "lead_id": "TeSt-12345",
    "campaign_id": 99887766,
    "user_column_data": [
      { "column_id": "FIRST_NAME", "string_value": "Ananya" },
      { "column_id": "LAST_NAME", "string_value": "Sharma" },
      { "column_id": "PHONE_NUMBER", "string_value": "+919876543210" },
      { "column_id": "EMAIL", "string_value": "ananya@example.com" },
      { "column_id": "EVENT_DATE", "string_value": "2026-11-20" },
      { "column_id": "BUDGET", "string_value": "₹1,50,000 - ₹3,00,000" }
    ]
  }'`
  : `curl -X POST "${appUrl}/api/webhooks/inquiries?key=${sampleModalIntegration.apiKey}&source=${sampleModalIntegration.provider}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "firstName": "Ananya",
    "lastName": "Sharma",
    "phone": "+91 98765 43210",
    "whatsapp": "+91 98765 43210",
    "email": "ananya@example.com",
    "eventDate": "2026-11-20",
    "eventType": "Wedding",
    "preferredContactTime": "Evening (5 PM - 8 PM)",
    "budgetRange": "₹1,50,000 - ₹3,00,000",
    "notes": "3-day destination wedding in Udaipur."
  }'`}
                  </pre>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setSampleModalIntegration(null)}>
                {t('common.close')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
