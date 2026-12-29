'use client';

import React, { useState, useTransition } from 'react';
import {
  Cloud,
  HardDrive,
  Server,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  KeyRound,
  Database,
  RefreshCw,
  Eye,
  EyeOff,
  Star,
  ExternalLink,
  Lock,
  Sparkles,
  Info,
  Check,
  Copy,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  XCircle,
} from 'lucide-react';
import { StorageProvider } from '@prisma/client';
import {
  saveStorageIntegrationAction,
  toggleStorageIntegrationAction,
  deleteStorageIntegrationAction,
  setDefaultStorageIntegrationAction,
  testStorageConnectionAction,
  prepareByosSelfTestAction,
  cleanupByosSelfTestAction,
} from '@/actions/storage.actions';
import {
  buildByosCorsPolicyJson,
  isForbiddenDownloadContentType,
} from '@/lib/storage/download-utils';
import { toast } from 'sonner';
import { useTranslation } from '@/providers/i18n-context';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export interface StorageIntegrationItem {
  id: string;
  provider: 'GOOGLE_DRIVE' | 'AWS_S3' | 'CLOUDFLARE_R2';
  isActive: boolean;
  isDefault: boolean;
  recordCount: number;
  createdAt: string | Date;
  updatedAt: string | Date;
}

interface StorageIntegrationClientProps {
  initialIntegrations: StorageIntegrationItem[];
}

export function StorageIntegrationClient({ initialIntegrations }: StorageIntegrationClientProps) {
  const { t } = useTranslation();
  const [integrations, setIntegrations] = useState<StorageIntegrationItem[]>(initialIntegrations);
  const [isPending, startTransition] = useTransition();

  // Handle redirect query params (e.g. from Google OAuth callback)
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const urlParams = new URLSearchParams(window.location.search);
    const success = urlParams.get('success');
    const error = urlParams.get('error');

    if (success === 'google_connected') {
      toast.success(t('settings.storage.toastGoogleConnected'));
      window.history.replaceState({}, document.title, window.location.pathname);
    } else if (error) {
      toast.error(t('settings.storage.toastGoogleFailed', { error: error.replace(/_/g, ' ') }));
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, [t]);

  // Dialog states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<'AWS_S3' | 'CLOUDFLARE_R2' | 'GOOGLE_DRIVE'>('AWS_S3');
  const [editingIntegration, setEditingIntegration] = useState<StorageIntegrationItem | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Form states - AWS S3
  const [s3AccessKey, setS3AccessKey] = useState('');
  const [s3SecretKey, setS3SecretKey] = useState('');
  const [s3Bucket, setS3Bucket] = useState('');
  const [s3Region, setS3Region] = useState('ap-south-1');
  const [s3Endpoint, setS3Endpoint] = useState('');

  // Form states - Cloudflare R2
  const [r2AccountId, setR2AccountId] = useState('');
  const [r2AccessKey, setR2AccessKey] = useState('');
  const [r2SecretKey, setR2SecretKey] = useState('');
  const [r2Bucket, setR2Bucket] = useState('');
  const [r2PublicUrl, setR2PublicUrl] = useState('');

  // Common Form states
  const [isDefault, setIsDefault] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [showSecretKey, setShowSecretKey] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Connection testing & 1-click CORS + Download self-test states
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [testingIntegrationId, setTestingIntegrationId] = useState<string | null>(null);
  const [selfTestStates, setSelfTestStates] = useState<
    Record<
      string,
      {
        running: boolean;
        put: 'idle' | 'pass' | 'fail';
        get: 'idle' | 'pass' | 'fail';
        cleanup: 'idle' | 'pass' | 'fail';
        error?: string;
        cleanupWarning?: string;
      }
    >
  >({});

  // CORS helper states
  const [isCorsOpen, setIsCorsOpen] = useState(false);
  const [hasCopiedCors, setHasCopiedCors] = useState(false);
  const [corsAppOrigin, setCorsAppOrigin] = useState<string>(
    process.env.NEXT_PUBLIC_APP_URL || ''
  );

  React.useEffect(() => {
    if (process.env.NEXT_PUBLIC_APP_URL || typeof window === 'undefined') return;
    const timer = setTimeout(() => {
      setCorsAppOrigin(window.location.origin);
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  // Open modal for new integration
  const handleOpenAddModal = (provider?: 'AWS_S3' | 'CLOUDFLARE_R2' | 'GOOGLE_DRIVE') => {
    setEditingIntegration(null);
    setSelectedProvider(provider || 'AWS_S3');
    resetForm();
    setIsModalOpen(true);
  };

  const resetForm = () => {
    setS3AccessKey('');
    setS3SecretKey('');
    setS3Bucket('');
    setS3Region('ap-south-1');
    setS3Endpoint('');

    setR2AccountId('');
    setR2AccessKey('');
    setR2SecretKey('');
    setR2Bucket('');
    setR2PublicUrl('');

    setIsDefault(integrations.length === 0);
    setIsActive(true);
    setShowSecretKey(false);
    setFormError(null);
    setTestResult(null);
    setIsTestingConnection(false);
    setIsCorsOpen(false);
  };

  // Submit integration form
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    let credentials: Record<string, any> = {};

    if (selectedProvider === 'AWS_S3') {
      if (!s3AccessKey.trim()) {
        setFormError(t('settings.storage.errS3AccessKeyReq'));
        return;
      }
      if (!s3SecretKey.trim()) {
        setFormError(t('settings.storage.errS3SecretKeyReq'));
        return;
      }
      if (!s3Bucket.trim()) {
        setFormError(t('settings.storage.errS3BucketReq'));
        return;
      }
      if (!s3Region.trim()) {
        setFormError(t('settings.storage.errS3RegionReq'));
        return;
      }

      credentials = {
        accessKeyId: s3AccessKey.trim(),
        secretAccessKey: s3SecretKey.trim(),
        bucket: s3Bucket.trim(),
        region: s3Region.trim(),
        ...(s3Endpoint.trim() ? { endpoint: s3Endpoint.trim() } : {}),
      };
    } else if (selectedProvider === 'CLOUDFLARE_R2') {
      if (!r2AccountId.trim()) {
        setFormError(t('settings.storage.errR2AccountIdReq'));
        return;
      }
      if (!r2AccessKey.trim()) {
        setFormError(t('settings.storage.errR2AccessKeyReq'));
        return;
      }
      if (!r2SecretKey.trim()) {
        setFormError(t('settings.storage.errR2SecretKeyReq'));
        return;
      }
      if (!r2Bucket.trim()) {
        setFormError(t('settings.storage.errR2BucketReq'));
        return;
      }

      credentials = {
        accountId: r2AccountId.trim(),
        accessKeyId: r2AccessKey.trim(),
        secretAccessKey: r2SecretKey.trim(),
        bucket: r2Bucket.trim(),
        ...(r2PublicUrl.trim() ? { publicUrl: r2PublicUrl.trim() } : {}),
      };
    } else if (selectedProvider === 'GOOGLE_DRIVE') {
      window.location.assign('/api/integrations/google/init');
      return;
    }

    startTransition(async () => {
      const payload = {
        ...(editingIntegration ? { id: editingIntegration.id } : {}),
        provider: selectedProvider as StorageProvider,
        credentials,
        isActive,
        isDefault,
      };

      const result = await saveStorageIntegrationAction(payload);

      if (!result.success) {
        setFormError(result.error || t('settings.storage.toastSaveFailed'));
        toast.error(result.error || t('settings.storage.toastConnectFailed'));
        return;
      }

      const providerLabel = getProviderInfo(selectedProvider).shortName;
      toast.success(
        editingIntegration
          ? t('settings.storage.toastUpdatedSuccess', { provider: providerLabel })
          : t('settings.storage.toastConnectedSuccess', { provider: providerLabel })
      );

      // Update state locally
      const savedItem = result.data as StorageIntegrationItem;
      setIntegrations((prev) => {
        let updatedList: StorageIntegrationItem[];
        if (editingIntegration) {
          updatedList = prev.map((item) => (item.id === savedItem.id ? { ...item, ...savedItem } : item));
        } else {
          updatedList = [savedItem, ...prev];
        }

        // If saved as default, unmark other defaults
        if (savedItem.isDefault) {
          updatedList = updatedList.map((item) =>
            item.id === savedItem.id ? item : { ...item, isDefault: false }
          );
        }
        return updatedList;
      });

      setIsModalOpen(false);
      resetForm();
    });
  };

  // Toggle active status
  const handleToggleActive = (id: string, currentActive: boolean) => {
    startTransition(async () => {
      const nextActive = !currentActive;
      const result = await toggleStorageIntegrationAction(id, nextActive);

      if (!result.success) {
        toast.error(result.error || t('settings.storage.toastStatusUpdateFailed'));
        return;
      }

      setIntegrations((prev) =>
        prev.map((item) => (item.id === id ? { ...item, isActive: nextActive } : item))
      );

      toast.success(
        nextActive
          ? t('settings.storage.toastProviderActivated')
          : t('settings.storage.toastProviderDeactivated')
      );
    });
  };

  // Set as default provider
  const handleSetDefault = (id: string) => {
    startTransition(async () => {
      const result = await setDefaultStorageIntegrationAction(id);

      if (!result.success) {
        toast.error(result.error || t('settings.storage.toastSetDefaultFailed'));
        return;
      }

      setIntegrations((prev) =>
        prev.map((item) => ({
          ...item,
          isDefault: item.id === id,
          isActive: item.id === id ? true : item.isActive,
        }))
      );

      toast.success(t('settings.storage.toastDefaultUpdated'));
    });
  };

  // Delete/Disconnect provider
  const handleDeleteConfirm = () => {
    if (!deleteConfirmId) return;

    startTransition(async () => {
      const result = await deleteStorageIntegrationAction(deleteConfirmId);

      if (!result.success) {
        toast.error(result.error || t('settings.storage.toastRemoveFailed'));
        return;
      }

      setIntegrations((prev) => prev.filter((item) => item.id !== deleteConfirmId));
      toast.success(t('settings.storage.toastDisconnectedSuccess'));
      setDeleteConfirmId(null);
    });
  };

  // Test live connection for entered credentials in modal
  const handleTestModalConnection = async () => {
    setFormError(null);
    setTestResult(null);

    let credentials: Record<string, any> = {};

    if (selectedProvider === 'AWS_S3') {
      if (!s3AccessKey.trim()) {
        setFormError(t('settings.storage.errTestS3AccessKeyReq'));
        return;
      }
      if (!s3SecretKey.trim()) {
        setFormError(t('settings.storage.errTestS3SecretKeyReq'));
        return;
      }
      if (!s3Bucket.trim()) {
        setFormError(t('settings.storage.errTestS3BucketReq'));
        return;
      }
      if (!s3Region.trim()) {
        setFormError(t('settings.storage.errTestS3RegionReq'));
        return;
      }

      credentials = {
        accessKeyId: s3AccessKey.trim(),
        secretAccessKey: s3SecretKey.trim(),
        bucket: s3Bucket.trim(),
        region: s3Region.trim(),
        ...(s3Endpoint.trim() ? { endpoint: s3Endpoint.trim() } : {}),
      };
    } else if (selectedProvider === 'CLOUDFLARE_R2') {
      if (!r2AccountId.trim()) {
        setFormError(t('settings.storage.errTestR2AccountIdReq'));
        return;
      }
      if (!r2AccessKey.trim()) {
        setFormError(t('settings.storage.errTestR2AccessKeyReq'));
        return;
      }
      if (!r2SecretKey.trim()) {
        setFormError(t('settings.storage.errTestR2SecretKeyReq'));
        return;
      }
      if (!r2Bucket.trim()) {
        setFormError(t('settings.storage.errTestR2BucketReq'));
        return;
      }

      credentials = {
        accountId: r2AccountId.trim(),
        accessKeyId: r2AccessKey.trim(),
        secretAccessKey: r2SecretKey.trim(),
        bucket: r2Bucket.trim(),
        ...(r2PublicUrl.trim() ? { publicUrl: r2PublicUrl.trim() } : {}),
      };
    } else {
      return;
    }

    setIsTestingConnection(true);
    try {
      const result = await testStorageConnectionAction({
        provider: selectedProvider as StorageProvider,
        credentials,
      });

      if (result.success) {
        toast.success(result.message || t('settings.storage.toastConnVerified'));
        setTestResult({
          success: true,
          message:
            result.message ||
            t('settings.storage.toastConnVerifiedBucket', {
              bucket: String(credentials.bucket || ''),
            }),
        });
      } else {
        toast.error(result.error || t('settings.storage.toastConnTestFailed'));
        setTestResult({
          success: false,
          message: result.error || t('settings.storage.toastConnFailedCheckCreds'),
        });
      }
    } catch (err: any) {
      toast.error(err.message || t('settings.storage.toastConnTestFailed'));
      setTestResult({
        success: false,
        message: err.message || t('settings.storage.toastConnTestUnexpected'),
      });
    } finally {
      setIsTestingConnection(false);
    }
  };

  // Test live connection for an already connected integration card
  const handleTestExistingIntegration = async (id: string) => {
    setTestingIntegrationId(id);
    try {
      const result = await testStorageConnectionAction({ integrationId: id });
      if (result.success) {
        toast.success(result.message || t('settings.storage.toastConnVerified'));
      } else {
        toast.error(result.error || t('settings.storage.toastConnTestFailed'));
      }
    } catch (err: any) {
      toast.error(err.message || t('settings.storage.toastConnTestFailed'));
    } finally {
      setTestingIntegrationId(null);
    }
  };

  const corsPolicyJson = React.useMemo(
    () => buildByosCorsPolicyJson(corsAppOrigin),
    [corsAppOrigin]
  );

  // 1-Click Live Upload (PUT) -> Download + CORS (GET) -> Server Cleanup Self-Test
  const handleRunCorsSelfTest = async (id: string) => {
    setSelfTestStates((prev) => ({
      ...prev,
      [id]: { running: true, put: 'idle', get: 'idle', cleanup: 'idle' },
    }));

    let probeObjectKey: string | undefined;
    let putStatus: 'idle' | 'pass' | 'fail' = 'idle';
    let getStatus: 'idle' | 'pass' | 'fail' = 'idle';
    let cleanupStatus: 'idle' | 'pass' | 'fail' = 'idle';
    let failureMsg: string | undefined;
    let cleanupWarning: string | undefined;

    try {
      const prep = await prepareByosSelfTestAction(id);
      if (!prep.success) {
        failureMsg = prep.error || t('settings.storage.toastConnTestFailed');
        toast.error(failureMsg);
        return;
      }

      if (prep.skippedCors) {
        toast.info(prep.message || t('settings.storage.toastConnVerified'));
        return;
      }

      probeObjectKey = prep.objectKey;
      const expectedText = prep.probeText || 'framiq-byos-selftest-ok';

      // Step 2: Browser PUT probe
      try {
        const putRes = await fetch(prep.putUrl!, {
          method: 'PUT',
          headers: { 'Content-Type': 'text/plain' },
          body: expectedText,
        });
        if (!putRes.ok) {
          putStatus = 'fail';
          failureMsg = `${t('settings.storage.toastSelfTestPutFail')} (HTTP ${putRes.status})`;
          toast.error(failureMsg);
          return;
        }
        putStatus = 'pass';
      } catch {
        putStatus = 'fail';
        failureMsg = t('settings.storage.toastSelfTestPutFail');
        toast.error(failureMsg);
        return;
      }

      // Step 3: Browser GET + CORS probe
      try {
        const getRes = await fetch(prep.getUrl!, { method: 'GET', mode: 'cors' });
        const contentType = getRes.headers.get('content-type');
        if (!getRes.ok || isForbiddenDownloadContentType(contentType)) {
          getStatus = 'fail';
          failureMsg = `${t('settings.storage.toastSelfTestGetFail')} (HTTP ${getRes.status})`;
          toast.error(failureMsg);
          return;
        }
        const downloadedText = await getRes.text();
        if (downloadedText !== expectedText) {
          getStatus = 'fail';
          failureMsg = t('settings.storage.toastSelfTestGetFail');
          toast.error(failureMsg);
          return;
        }
        getStatus = 'pass';
      } catch {
        getStatus = 'fail';
        failureMsg = t('settings.storage.toastSelfTestGetFail');
        toast.error(failureMsg);
        return;
      }

      toast.success(t('settings.storage.toastSelfTestPass'));
    } catch (err: any) {
      failureMsg = err?.message || t('settings.storage.toastConnTestUnexpected');
      toast.error(failureMsg);
    } finally {
      // Step 4: Guaranteed server-side cleanup whenever a probe key was provisioned
      if (probeObjectKey) {
        try {
          const cleanRes = await cleanupByosSelfTestAction(id, probeObjectKey);
          if (cleanRes.success) {
            cleanupStatus = 'pass';
          } else {
            cleanupStatus = 'fail';
            cleanupWarning = cleanRes.error || t('settings.storage.toastSelfTestCleanupWarn');
            toast.warning(cleanupWarning);
          }
        } catch {
          cleanupStatus = 'fail';
          cleanupWarning = t('settings.storage.toastSelfTestCleanupWarn');
          toast.warning(cleanupWarning);
        }
      }

      setSelfTestStates((prev) => ({
        ...prev,
        [id]: {
          running: false,
          put: putStatus,
          get: getStatus,
          cleanup: cleanupStatus,
          error: failureMsg,
          cleanupWarning,
        },
      }));
    }
  };

  const handleCopyCors = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(corsPolicyJson);
      setHasCopiedCors(true);
      toast.success(t('settings.storage.toastCorsCopied'));
      setTimeout(() => setHasCopiedCors(false), 3000);
    }
  };

  // Formatting helpers
  const getProviderInfo = (provider: StorageProvider | string) => {
    switch (provider) {
      case 'AWS_S3':
        return {
          title: t('settings.storage.providers.AWS_S3_title'),
          shortName: 'AWS S3',
          icon: Server,
          color: 'text-amber-500 bg-amber-500/10 border-amber-500/20',
          badgeColor: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
          description: t('settings.storage.providers.AWS_S3_desc'),
        };
      case 'CLOUDFLARE_R2':
        return {
          title: t('settings.storage.providers.CLOUDFLARE_R2_title'),
          shortName: 'Cloudflare R2',
          icon: Cloud,
          color: 'text-orange-500 bg-orange-500/10 border-orange-500/20',
          badgeColor: 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300',
          description: t('settings.storage.providers.CLOUDFLARE_R2_desc'),
        };
      case 'GOOGLE_DRIVE':
        return {
          title: t('settings.storage.providers.GOOGLE_DRIVE_title'),
          shortName: 'Google Drive',
          icon: HardDrive,
          color: 'text-blue-500 bg-blue-500/10 border-blue-500/20',
          badgeColor: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
          description: t('settings.storage.providers.GOOGLE_DRIVE_desc'),
        };
      default:
        return {
          title: provider,
          shortName: provider,
          icon: Database,
          color: 'text-slate-500 bg-slate-500/10 border-slate-500/20',
          badgeColor: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300',
          description: t('settings.storage.providers.fallbackDesc'),
        };
    }
  };

  const formatDate = (date: string | Date | undefined) => {
    if (!date) return '—';
    return new Date(date).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  return (
    <div className="space-y-8">
      {/* Information & Zero Markup Banner */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="border border-border/80 bg-card/60 backdrop-blur-sm">
          <CardContent className="p-5 flex items-start gap-4">
            <div className="p-2.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="font-semibold text-sm">{t('settings.storage.benefitZeroTitle')}</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {t('settings.storage.benefitZeroDesc')}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="border border-border/80 bg-card/60 backdrop-blur-sm">
          <CardContent className="p-5 flex items-start gap-4">
            <div className="p-2.5 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="font-semibold text-sm">{t('settings.storage.benefitEncTitle')}</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {t('settings.storage.benefitEncDesc')}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="border border-border/80 bg-card/60 backdrop-blur-sm">
          <CardContent className="p-5 flex items-start gap-4">
            <div className="p-2.5 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="font-semibold text-sm">{t('settings.storage.benefitAutoTitle')}</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {t('settings.storage.benefitAutoDesc')}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Connected Integrations Section */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">{t('settings.storage.connectedProvidersTitle')}</h2>
            <p className="text-sm text-muted-foreground mt-0.5">
              {t('settings.storage.connectedProvidersSubtitle')}
            </p>
          </div>
          <Button
            onClick={() => handleOpenAddModal()}
            className="flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>{t('settings.storage.connectProviderBtn')}</span>
          </Button>
        </div>

        {integrations.length === 0 ? (
          <Card className="border-dashed border-2 bg-card/40">
            <CardContent className="py-12 flex flex-col items-center justify-center text-center space-y-4">
              <div className="p-4 rounded-full bg-primary/10 text-primary">
                <Cloud className="w-8 h-8" />
              </div>
              <div className="max-w-md space-y-1">
                <h3 className="text-lg font-semibold">{t('settings.storage.emptyTitle')}</h3>
                <p className="text-sm text-muted-foreground">
                  {t('settings.storage.emptyDesc')}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <Button
                  variant="outline"
                  onClick={() => handleOpenAddModal('CLOUDFLARE_R2')}
                  className="flex items-center gap-2"
                >
                  <Cloud className="w-4 h-4 text-orange-500" />
                  {t('settings.storage.connectR2Btn')}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => handleOpenAddModal('AWS_S3')}
                  className="flex items-center gap-2"
                >
                  <Server className="w-4 h-4 text-amber-500" />
                  {t('settings.storage.connectS3Btn')}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => handleOpenAddModal('GOOGLE_DRIVE')}
                  className="flex items-center gap-2"
                >
                  <HardDrive className="w-4 h-4 text-blue-500" />
                  {t('settings.storage.connectGoogleBtn')}
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {integrations.map((item) => {
              const info = getProviderInfo(item.provider);
              const ProviderIcon = info.icon;

              return (
                <Card
                  key={item.id}
                  className={`relative flex flex-col justify-between transition-all duration-200 border ${
                    item.isDefault
                      ? 'border-primary/60 shadow-sm ring-1 ring-primary/20'
                      : 'border-border/80 hover:border-primary/40'
                  }`}
                >
                  <CardContent className="p-5 space-y-4">
                    {/* Header with Provider Icon & Badges */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className={`p-2.5 rounded-lg border ${info.color}`}>
                          <ProviderIcon className="w-5 h-5" />
                        </div>
                        <div>
                          <h3 className="font-semibold text-base leading-tight">{info.shortName}</h3>
                          <span className="text-xs text-muted-foreground">{info.title}</span>
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1.5">
                        {item.isDefault && (
                          <Badge className="bg-primary/15 text-primary hover:bg-primary/20 border-primary/20 text-xs flex items-center gap-1 font-medium">
                            <Star className="w-3 h-3 fill-primary" />
                            {t('settings.storage.defaultBadge')}
                          </Badge>
                        )}
                        <Badge
                          variant="outline"
                          className={
                            item.isActive
                              ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20 dark:text-emerald-400'
                              : 'bg-muted text-muted-foreground'
                          }
                        >
                          {item.isActive ? t('common.status.active') : t('settings.branches.inactiveBadge')}
                        </Badge>
                      </div>
                    </div>

                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {info.description}
                    </p>

                    {/* Stats & Meta info */}
                    <div className="pt-2 border-t border-border/60 grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <span className="text-muted-foreground block">{t('settings.storage.linkedAssetsLabel')}</span>
                        <span className="font-medium text-foreground">
                          {item.recordCount === 1
                            ? t('settings.storage.fileCountOne', { count: item.recordCount })
                            : t('settings.storage.fileCountMany', { count: item.recordCount })}
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block">{t('settings.storage.connectedOnLabel')}</span>
                        <span className="font-medium text-foreground">{formatDate(item.createdAt)}</span>
                      </div>
                    </div>

                    {/* Step-by-step live PUT / GET+CORS / Cleanup Self-Test status */}
                    {selfTestStates[item.id] && (
                      <div className="pt-2 border-t border-border/60 space-y-2 text-[11px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(
                            [
                              ['put', t('settings.storage.corsSelfTestStepPut')],
                              ['get', t('settings.storage.corsSelfTestStepGet')],
                              ['cleanup', t('settings.storage.corsSelfTestStepCleanup')],
                            ] as const
                          ).map(([stepKey, stepLabel]) => {
                            const status = selfTestStates[item.id][stepKey];
                            return (
                              <span
                                key={stepKey}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-medium ${
                                  status === 'pass'
                                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                    : status === 'fail'
                                    ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30'
                                    : 'bg-muted text-muted-foreground border-border/60'
                                }`}
                              >
                                {status === 'pass' ? (
                                  <CheckCircle2 className="w-3 h-3" />
                                ) : status === 'fail' ? (
                                  <XCircle className="w-3 h-3" />
                                ) : (
                                  <RefreshCw className={`w-3 h-3 ${selfTestStates[item.id].running ? 'animate-spin' : ''}`} />
                                )}
                                <span>{stepLabel}</span>
                              </span>
                            );
                          })}
                        </div>
                        {selfTestStates[item.id].error && (
                          <p className="text-rose-600 dark:text-rose-400 leading-snug">
                            {selfTestStates[item.id].error}
                          </p>
                        )}
                        {selfTestStates[item.id].cleanupWarning && (
                          <p className="text-amber-600 dark:text-amber-400 leading-snug">
                            {selfTestStates[item.id].cleanupWarning}
                          </p>
                        )}
                      </div>
                    )}
                  </CardContent>

                  {/* Actions Footer */}
                  <div className="px-5 py-3.5 bg-muted/30 border-t border-border/60 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isPending || testingIntegrationId === item.id}
                        onClick={() => handleTestExistingIntegration(item.id)}
                        className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground flex items-center gap-1.5"
                        title={t('settings.storage.testConnTooltip')}
                      >
                        <ShieldCheck
                          className={`w-3.5 h-3.5 ${
                            testingIntegrationId === item.id ? 'animate-spin text-primary' : 'text-emerald-500'
                          }`}
                        />
                        <span>
                          {testingIntegrationId === item.id
                            ? t('settings.storage.testingBtn')
                            : t('settings.storage.testBtn')}
                        </span>
                      </Button>

                      {(item.provider === 'AWS_S3' || item.provider === 'CLOUDFLARE_R2') && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isPending || Boolean(selfTestStates[item.id]?.running)}
                          onClick={() => handleRunCorsSelfTest(item.id)}
                          className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground flex items-center gap-1.5"
                          title={t('settings.storage.corsSelfTestTooltip')}
                        >
                          <FlaskConical
                            className={`w-3.5 h-3.5 ${
                              selfTestStates[item.id]?.running ? 'animate-pulse text-primary' : 'text-amber-500'
                            }`}
                          />
                          <span>
                            {selfTestStates[item.id]?.running
                              ? t('settings.storage.corsSelfTestingBtn')
                              : t('settings.storage.corsSelfTestBtn')}
                          </span>
                        </Button>
                      )}

                      {!item.isDefault && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={isPending}
                          onClick={() => handleSetDefault(item.id)}
                          className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
                          title={t('settings.storage.setDefaultBtn')}
                        >
                          <Star className="w-3.5 h-3.5 mr-1" />
                          {t('settings.storage.setDefaultBtn')}
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isPending}
                        onClick={() => handleToggleActive(item.id, item.isActive)}
                        className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
                      >
                        {item.isActive ? t('settings.team.deactivateBtn') : t('settings.team.activateBtn')}
                      </Button>
                    </div>

                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={isPending}
                      onClick={() => setDeleteConfirmId(item.id)}
                      className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                      title={t('settings.storage.disconnectTooltip')}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}

        {/* Bucket CORS Configuration Guide Card */}
        <Card className="border-border/80 bg-card/60 overflow-hidden shadow-xs mt-6">
          <CardContent className="p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  <h3 className="font-semibold text-base">{t('settings.storage.corsCardTitle')}</h3>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t('settings.storage.corsCardDesc')}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyCors}
                className="flex items-center gap-1.5 text-xs shrink-0"
              >
                {hasCopiedCors ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>
                  {hasCopiedCors ? t('settings.storage.copiedPolicyBtn') : t('settings.storage.copyCorsJsonBtn')}
                </span>
              </Button>
            </div>

            <div className="relative">
              <pre className="p-3.5 rounded-xl bg-slate-950 text-slate-100 font-mono text-xs overflow-x-auto leading-relaxed border border-slate-800">
                {corsPolicyJson}
              </pre>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-muted-foreground pt-1">
              <div className="p-3 rounded-lg bg-muted/40 border border-border/60 space-y-1">
                <span className="font-semibold text-foreground block">{t('settings.storage.awsS3SetupLabel')}</span>
                <span>{t('settings.storage.awsS3SetupSteps')}</span>
              </div>
              <div className="p-3 rounded-lg bg-muted/40 border border-border/60 space-y-1">
                <span className="font-semibold text-foreground block">{t('settings.storage.cloudflareR2SetupLabel')}</span>
                <span>{t('settings.storage.cloudflareR2SetupSteps')}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Provider Capability Guide Card */}
        <Card className="border-border/80 bg-card/60 shadow-xs mt-4">
          <CardContent className="p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Info className="w-4 h-4 text-primary" />
              <h3 className="font-semibold text-sm">{t('settings.storage.capabilityCardTitle')}</h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-lg border border-orange-500/30 bg-orange-500/5 space-y-1">
                <span className="font-semibold text-foreground block">Cloudflare R2</span>
                <p className="text-muted-foreground leading-relaxed">
                  {t('settings.storage.capabilityR2Note')}
                </p>
              </div>
              <div className="p-3 rounded-lg border border-amber-500/30 bg-amber-500/5 space-y-1">
                <span className="font-semibold text-foreground block">AWS S3</span>
                <p className="text-muted-foreground leading-relaxed">
                  {t('settings.storage.capabilityS3Note')}
                </p>
              </div>
              <div className="p-3 rounded-lg border border-blue-500/30 bg-blue-500/5 space-y-1">
                <span className="font-semibold text-foreground block">Google Drive</span>
                <p className="text-muted-foreground leading-relaxed">
                  {t('settings.storage.capabilityDriveNote')}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Connect Storage Dialog */}
      <Dialog open={isModalOpen} onOpenChange={(open) => !open && setIsModalOpen(false)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-xl">
              <Cloud className="w-5 h-5 text-primary" />
              <span>{t('settings.storage.modalConnectTitle')}</span>
            </DialogTitle>
            <DialogDescription>
              {t('settings.storage.modalConnectDesc')}
            </DialogDescription>
          </DialogHeader>

          {/* Provider Selection Tabs */}
          <div className="space-y-4 my-2">
            <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('settings.storage.chooseProviderLabel')}
            </Label>
            <div className="grid grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => {
                  setSelectedProvider('AWS_S3');
                  setFormError(null);
                }}
                className={`flex flex-col items-center text-center p-3 rounded-xl border transition-all ${
                  selectedProvider === 'AWS_S3'
                    ? 'border-primary bg-primary/5 text-primary ring-2 ring-primary/20'
                    : 'border-border hover:border-primary/50 text-muted-foreground hover:text-foreground'
                }`}
              >
                <Server className="w-6 h-6 mb-1.5 text-amber-500" />
                <span className="text-sm font-semibold">AWS S3</span>
                <span className="text-[11px] opacity-75 mt-0.5">{t('settings.storage.awsSubLabel')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedProvider('CLOUDFLARE_R2');
                  setFormError(null);
                }}
                className={`flex flex-col items-center text-center p-3 rounded-xl border transition-all ${
                  selectedProvider === 'CLOUDFLARE_R2'
                    ? 'border-primary bg-primary/5 text-primary ring-2 ring-primary/20'
                    : 'border-border hover:border-primary/50 text-muted-foreground hover:text-foreground'
                }`}
              >
                <Cloud className="w-6 h-6 mb-1.5 text-orange-500" />
                <span className="text-sm font-semibold">Cloudflare R2</span>
                <span className="text-[11px] opacity-75 mt-0.5">{t('settings.storage.zeroEgressSubLabel')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedProvider('GOOGLE_DRIVE');
                  setFormError(null);
                }}
                className={`flex flex-col items-center text-center p-3 rounded-xl border transition-all ${
                  selectedProvider === 'GOOGLE_DRIVE'
                    ? 'border-primary bg-primary/5 text-primary ring-2 ring-primary/20'
                    : 'border-border hover:border-primary/50 text-muted-foreground hover:text-foreground'
                }`}
              >
                <HardDrive className="w-6 h-6 mb-1.5 text-blue-500" />
                <span className="text-sm font-semibold">Google Drive</span>
                <span className="text-[11px] opacity-75 mt-0.5">{t('settings.storage.workspaceDriveSubLabel')}</span>
              </button>
            </div>
          </div>

          {formError && (
            <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 pt-2">
            {/* AWS S3 Form */}
            {selectedProvider === 'AWS_S3' && (
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <Label htmlFor="s3AccessKey" className="text-xs">
                      {t('settings.storage.s3AccessKeyLabel')}
                    </Label>
                    <Input
                      id="s3AccessKey"
                      placeholder="AKIAIOSFODNN7EXAMPLE"
                      value={s3AccessKey}
                      onChange={(e) => setS3AccessKey(e.target.value)}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="s3SecretKey" className="text-xs">
                        {t('settings.storage.s3SecretKeyLabel')}
                      </Label>
                      <button
                        type="button"
                        onClick={() => setShowSecretKey(!showSecretKey)}
                        className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
                      >
                        {showSecretKey ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        {showSecretKey ? t('settings.storage.hideBtn') : t('settings.storage.showBtn')}
                      </button>
                    </div>
                    <Input
                      id="s3SecretKey"
                      type={showSecretKey ? 'text' : 'password'}
                      placeholder="wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY"
                      value={s3SecretKey}
                      onChange={(e) => setS3SecretKey(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <Label htmlFor="s3Bucket" className="text-xs">
                      {t('settings.storage.s3BucketLabel')}
                    </Label>
                    <Input
                      id="s3Bucket"
                      placeholder="pratima-studio-albums"
                      value={s3Bucket}
                      onChange={(e) => setS3Bucket(e.target.value)}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="s3Region" className="text-xs">
                      {t('settings.storage.s3RegionLabel')}
                    </Label>
                    <Input
                      id="s3Region"
                      placeholder="ap-south-1"
                      value={s3Region}
                      onChange={(e) => setS3Region(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="s3Endpoint" className="text-xs text-muted-foreground">
                    {t('settings.storage.s3CustomEndpointLabel')}
                  </Label>
                  <Input
                    id="s3Endpoint"
                    placeholder="https://s3.custom-gateway.com"
                    value={s3Endpoint}
                    onChange={(e) => setS3Endpoint(e.target.value)}
                  />
                  <p className="text-[11px] text-muted-foreground">
                    {t('settings.storage.s3CustomEndpointHint')}
                  </p>
                </div>
              </div>
            )}

            {/* Cloudflare R2 Form */}
            {selectedProvider === 'CLOUDFLARE_R2' && (
              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="r2AccountId" className="text-xs">
                    {t('settings.storage.r2AccountIdLabel')}
                  </Label>
                  <Input
                    id="r2AccountId"
                    placeholder="32-char hexadecimal account ID"
                    value={r2AccountId}
                    onChange={(e) => setR2AccountId(e.target.value)}
                    required
                  />
                  <p className="text-[11px] text-muted-foreground">
                    {t('settings.storage.r2AccountIdHint')}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <Label htmlFor="r2AccessKey" className="text-xs">
                      {t('settings.storage.r2AccessKeyLabel')}
                    </Label>
                    <Input
                      id="r2AccessKey"
                      placeholder="R2 API Token Access Key"
                      value={r2AccessKey}
                      onChange={(e) => setR2AccessKey(e.target.value)}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="r2SecretKey" className="text-xs">
                        {t('settings.storage.r2SecretKeyLabel')}
                      </Label>
                      <button
                        type="button"
                        onClick={() => setShowSecretKey(!showSecretKey)}
                        className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
                      >
                        {showSecretKey ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        {showSecretKey ? t('settings.storage.hideBtn') : t('settings.storage.showBtn')}
                      </button>
                    </div>
                    <Input
                      id="r2SecretKey"
                      type={showSecretKey ? 'text' : 'password'}
                      placeholder="R2 API Token Secret"
                      value={r2SecretKey}
                      onChange={(e) => setR2SecretKey(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <Label htmlFor="r2Bucket" className="text-xs">
                      {t('settings.storage.r2BucketLabel')}
                    </Label>
                    <Input
                      id="r2Bucket"
                      placeholder="pratima-media-bucket"
                      value={r2Bucket}
                      onChange={(e) => setR2Bucket(e.target.value)}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="r2PublicUrl" className="text-xs text-muted-foreground">
                      {t('settings.storage.r2PublicUrlLabel')}
                    </Label>
                    <Input
                      id="r2PublicUrl"
                      placeholder="https://media.pratimaphotography.com"
                      value={r2PublicUrl}
                      onChange={(e) => setR2PublicUrl(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Google Drive Form (Platform OAuth 2.0) */}
            {selectedProvider === 'GOOGLE_DRIVE' && (
              <div className="space-y-4 py-1">
                <div className="p-4 rounded-xl border border-blue-500/20 bg-blue-500/5 space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
                      <HardDrive className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-semibold text-sm">{t('settings.storage.googleTitle')}</h4>
                      <p className="text-xs text-muted-foreground">
                        {t('settings.storage.googleSubtitle')}
                      </p>
                    </div>
                  </div>

                  <ul className="text-xs text-muted-foreground space-y-1.5 pl-4 list-disc">
                    <li>{t('settings.storage.googleBullet1')}</li>
                    <li>{t('settings.storage.googleBullet2')}</li>
                    <li>{t('settings.storage.googleBullet3')}</li>
                  </ul>

                  <div className="pt-2">
                    <Button
                      type="button"
                      onClick={() => {
                        window.location.href = '/api/integrations/google/init';
                      }}
                      className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white font-medium py-2.5 shadow-sm"
                    >
                      <HardDrive className="w-4 h-4" />
                      <span>{t('settings.storage.googleOAuthBtn')}</span>
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* Checkbox Options (for AWS S3 and Cloudflare R2) */}
            {selectedProvider !== 'GOOGLE_DRIVE' && (
              <div className="pt-2 border-t border-border/80 space-y-2">
                <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isDefault}
                    onChange={(e) => setIsDefault(e.target.checked)}
                    className="rounded text-primary focus:ring-primary w-4 h-4"
                  />
                  <span>{t('settings.storage.setAsDefaultCheck')}</span>
                </label>

                <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="rounded text-primary focus:ring-primary w-4 h-4"
                  />
                  <span>{t('settings.storage.activeImmediateCheck')}</span>
                </label>
              </div>
            )}

            {/* CORS Helper Note */}
            {(selectedProvider === 'AWS_S3' || selectedProvider === 'CLOUDFLARE_R2') && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
                    <span className="text-xs font-bold text-foreground">
                      {t('settings.storage.modalCorsLabel')}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setIsCorsOpen(!isCorsOpen)}
                    className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground flex items-center gap-1"
                  >
                    <span>{isCorsOpen ? t('settings.storage.hideBtn') : t('settings.storage.showPolicyBtn')}</span>
                    {isCorsOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  </Button>
                </div>

                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  {t('settings.storage.modalCorsNote')}{' '}
                  <strong>{selectedProvider === 'AWS_S3' ? 'AWS S3 (Permissions -> CORS)' : 'Cloudflare R2 (Settings -> CORS Policy)'}</strong>
                </p>

                {isCorsOpen && (
                  <div className="space-y-2 pt-1">
                    <div className="relative">
                      <pre className="p-2.5 rounded-lg bg-black/80 text-white font-mono text-[11px] overflow-x-auto max-h-36 leading-relaxed">
                        {corsPolicyJson}
                      </pre>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={handleCopyCors}
                        className="absolute top-2 right-2 h-7 px-2 text-[10px] flex items-center gap-1 bg-white/20 hover:bg-white/30 text-white border-0"
                      >
                        {hasCopiedCors ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{hasCopiedCors ? t('settings.storage.copiedShortBtn') : t('settings.storage.copyJsonBtn')}</span>
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Test Connection Live Result */}
            {testResult && (
              <div
                className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                  testResult.success
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                    : 'bg-destructive/10 border-destructive/20 text-destructive'
                }`}
              >
                {testResult.success ? (
                  <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-destructive" />
                )}
                <div className="space-y-0.5">
                  <span className="font-semibold block">
                    {testResult.success ? t('settings.storage.testResultVerified') : t('settings.storage.testResultFailed')}
                  </span>
                  <span>{testResult.message}</span>
                </div>
              </div>
            )}

            {/* Security Notice */}
            <div className="p-3 rounded-lg bg-muted/40 border text-xs flex items-center gap-2 text-muted-foreground">
              <Lock className="w-3.5 h-3.5 text-primary shrink-0" />
              <span>
                {t('settings.storage.aesFooterNotice')}
              </span>
            </div>

            <DialogFooter className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-2">
              {selectedProvider !== 'GOOGLE_DRIVE' && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleTestModalConnection}
                  disabled={isPending || isTestingConnection}
                  className="w-full sm:w-auto flex items-center justify-center gap-1.5 text-xs mr-auto border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10"
                >
                  <ShieldCheck
                    className={`w-3.5 h-3.5 ${
                      isTestingConnection ? 'animate-spin text-primary' : 'text-emerald-500'
                    }`}
                  />
                  <span>
                    {isTestingConnection ? t('settings.storage.testingBucketBtn') : t('settings.storage.testConnectionBtn')}
                  </span>
                </Button>
              )}
              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsModalOpen(false)}
                  disabled={isPending || isTestingConnection}
                >
                  {t('common.cancel')}
                </Button>
                {selectedProvider !== 'GOOGLE_DRIVE' && (
                  <Button type="submit" disabled={isPending || isTestingConnection} className="flex items-center gap-2">
                    {isPending ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>{t('settings.storage.encryptingSavingBtn')}</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-4 h-4" />
                        <span>{t('settings.storage.saveConnectBtn')}</span>
                      </>
                    )}
                  </Button>
                )}
              </div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Disconnect Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteConfirmId)}
        onOpenChange={(open) => !open && setDeleteConfirmId(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-destructive flex items-center gap-2">
              <AlertCircle className="w-5 h-5" />
              <span>{t('settings.storage.disconnectTitle')}</span>
            </DialogTitle>
            <DialogDescription>
              {t('settings.storage.disconnectDesc')}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="pt-2">
            <Button
              variant="outline"
              onClick={() => setDeleteConfirmId(null)}
              disabled={isPending}
            >
              {t('common.cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={handleDeleteConfirm}
              disabled={isPending}
              className="flex items-center gap-2"
            >
              {isPending && <RefreshCw className="w-4 h-4 animate-spin" />}
              <span>{t('settings.storage.confirmDisconnectBtn')}</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
