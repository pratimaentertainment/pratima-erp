'use client';

import React, { useState, useRef } from 'react';
import Link from 'next/link';
import {
  Palette,
  Sparkles,
  ImagePlus,
  Upload,
  MapPin,
  Link2,
  ArrowUp,
  ArrowDown,
  Trash2,
  ExternalLink,
  Save,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Award,
  Share2,
  Cloud,
  Check,
  Images,
  ShieldCheck,
  Info,
  Plus,
  Star,
  HelpCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  STOREFRONT_THEMES,
  STOREFRONT_ACCENT_COLORS,
  STOREFRONT_THEME_CONFIG,
  STOREFRONT_ACCENT_CONFIG,
  type StorefrontThemeId,
  type StorefrontAccentId,
} from '@/constants/storefront-themes.constants';
import {
  isSafeStorefrontImageUrl,
  type StorefrontConfig,
  type StorefrontHeroImage,
} from '@/lib/validations/storefront-config.schema';
import {
  saveStorefrontSettingsAction,
  type StorefrontSettingsBootstrap,
} from '@/actions/storefront-settings.actions';
import {
  initiateStorefrontByosUploadAction,
  finalizeStorefrontByosUploadAction,
  deleteStorefrontByosObjectAction,
} from '@/actions/storefront-media.actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/providers/i18n-context';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
]);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

interface StorefrontSettingsClientProps {
  initialData: StorefrontSettingsBootstrap;
}

export function StorefrontSettingsClient({ initialData }: StorefrontSettingsClientProps) {
  const { t } = useTranslation();
  const { tenant, commitmentTenets, byosCapability, gmb, publicBaseUrl } = initialData;

  const [config, setConfig] = useState<StorefrontConfig>(initialData.config);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<'hero' | 'og' | null>(null);

  // Add Hero URL popover/inline panel
  const [showAddUrlBox, setShowAddUrlBox] = useState(false);
  const [customUrlInput, setCustomUrlInput] = useState('');
  const [customAltInput, setCustomAltInput] = useState('');

  // GMB Picker dialog
  const [gmbPickerTarget, setGmbPickerTarget] = useState<'hero' | 'og' | null>(null);

  const heroFileInputRef = useRef<HTMLInputElement | null>(null);
  const ogFileInputRef = useRef<HTMLInputElement | null>(null);

  const activeTheme = STOREFRONT_THEME_CONFIG[config.theme] || STOREFRONT_THEME_CONFIG.royal_dark;
  const activeAccent =
    STOREFRONT_ACCENT_CONFIG[config.accentColor] || STOREFRONT_ACCENT_CONFIG.amber;

  const liveStorefrontPath = tenant.slug ? `/${tenant.slug}` : null;

  const resolveByosSourceUpload = async (
    file: File,
    slot: 'hero' | 'og'
  ): Promise<{ url: string; storageKey: string } | null> => {
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      toast.error(t('settings.storefront.toastInvalidImageType'));
      return null;
    }
    if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
      toast.error(t('settings.storefront.toastMaxSize'));
      return null;
    }

    setUploadingSlot(slot);
    try {
      const initRes = await initiateStorefrontByosUploadAction({
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        slot,
      });

      if (!initRes.success || !initRes.data) {
        toast.error(initRes.error || t('settings.storefront.toastInitByosFailed'));
        return null;
      }

      const { uploadUrl, headers, integrationId, provider, storageKey, finalUrl } = initRes.data;

      // Upload directly from browser -> tenant BYOS storage
      const uploadResponse = await new Promise<{ status: number; responseText: string }>(
        (resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open('PUT', uploadUrl, true);
          Object.entries(headers || {}).forEach(([k, v]) => {
            xhr.setRequestHeader(k, v);
          });
          xhr.onload = () => resolve({ status: xhr.status, responseText: xhr.responseText });
          xhr.onerror = () => reject(new Error(t('settings.storefront.toastUploadUnexpected')));
          xhr.send(file);
        }
      );

      if (uploadResponse.status < 200 || uploadResponse.status >= 300) {
        toast.error(t('settings.storefront.toastUploadHttpError', { status: uploadResponse.status }));
        return null;
      }

      let resolvedKey = storageKey;
      let resolvedUrl = finalUrl;

      if (provider === 'GOOGLE_DRIVE' || uploadUrl.includes('googleapis.com')) {
        try {
          const parsed = JSON.parse(uploadResponse.responseText);
          if (parsed?.id) {
            resolvedKey = parsed.id;
            resolvedUrl = `https://drive.google.com/thumbnail?id=${parsed.id}&sz=w2500`;
          }
        } catch {
          const match = uploadResponse.responseText.match(/"id"\s*:\s*"([^"]+)"/);
          if (match?.[1]) {
            resolvedKey = match[1];
            resolvedUrl = `https://drive.google.com/thumbnail?id=${match[1]}&sz=w2500`;
          }
        }
      }

      if (!resolvedKey || !resolvedUrl) {
        toast.error(t('settings.storefront.toastExtractRefFailed'));
        return null;
      }

      const finRes = await finalizeStorefrontByosUploadAction({
        integrationId,
        storageKey: resolvedKey,
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        url: resolvedUrl,
        slot,
      });

      if (!finRes.success || !finRes.data) {
        toast.error(finRes.error || t('settings.storefront.toastFinalizeFailed'));
        return null;
      }

      return finRes.data;
    } catch (err: any) {
      toast.error(err?.message || t('settings.storefront.toastUploadUnexpected'));
      return null;
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleHeroFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (config.heroImages.length >= 5) {
      toast.error(t('settings.storefront.toastMax5Hero'));
      return;
    }

    const uploaded = await resolveByosSourceUpload(file, 'hero');
    if (!uploaded) return;

    const cleanAlt = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 120);
    setConfig((prev) => ({
      ...prev,
      heroImages: [
        ...prev.heroImages,
        {
          url: uploaded.url,
          alt: cleanAlt || `${tenant.name} showcase`,
          source: 'byos',
          storageKey: uploaded.storageKey,
        },
      ],
    }));
    toast.success(t('settings.storefront.toastHeroByosSuccess'));
  };

  const handleOgFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const uploaded = await resolveByosSourceUpload(file, 'og');
    if (!uploaded) return;

    setConfig((prev) => ({
      ...prev,
      ogImageUrl: uploaded.url,
    }));
    toast.success(t('settings.storefront.toastOgByosSuccess'));
  };

  const handleAddUrlSlide = () => {
    if (config.heroImages.length >= 5) {
      toast.error(t('settings.storefront.toastMax5Hero'));
      return;
    }
    const trimmedUrl = customUrlInput.trim();
    if (!isSafeStorefrontImageUrl(trimmedUrl)) {
      toast.error(t('settings.storefront.toastInvalidHttpsUrl'));
      return;
    }

    setConfig((prev) => ({
      ...prev,
      heroImages: [
        ...prev.heroImages,
        {
          url: trimmedUrl,
          alt: customAltInput.trim().slice(0, 180),
          source: 'url',
        },
      ],
    }));
    setCustomUrlInput('');
    setCustomAltInput('');
    setShowAddUrlBox(false);
    toast.success(t('settings.storefront.toastSlideAdded'));
  };

  const handlePickGmbPhoto = (photoUrl: string, attribution?: string | null) => {
    if (gmbPickerTarget === 'og') {
      setConfig((prev) => ({
        ...prev,
        ogImageUrl: photoUrl,
      }));
      setGmbPickerTarget(null);
      toast.success(t('settings.storefront.toastGmbOgPicked'));
      return;
    }

    if (config.heroImages.length >= 5) {
      toast.error(t('settings.storefront.toastMax5Hero'));
      return;
    }

    if (config.heroImages.some((img) => img.url === photoUrl)) {
      toast.info(t('settings.storefront.toastAlreadyInHero'));
      return;
    }

    setConfig((prev) => ({
      ...prev,
      heroImages: [
        ...prev.heroImages,
        {
          url: photoUrl,
          alt: attribution ? `Captured by ${attribution}` : `${tenant.name} showcase`,
          source: 'gmb',
        },
      ],
    }));
    toast.success(t('settings.storefront.toastGmbHeroAdded'));
  };

  const handleMoveSlide = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= config.heroImages.length) return;
    setConfig((prev) => {
      const updated = [...prev.heroImages];
      const [item] = updated.splice(index, 1);
      updated.splice(nextIndex, 0, item);
      return { ...prev, heroImages: updated };
    });
  };

  const handleRemoveSlide = async (index: number) => {
    const target = config.heroImages[index];
    setConfig((prev) => ({
      ...prev,
      heroImages: prev.heroImages.filter((_, idx) => idx !== index),
    }));

    if (target?.source === 'byos' && target.storageKey) {
      deleteStorefrontByosObjectAction({ storageKey: target.storageKey }).catch(() => {});
    }
  };

  const handleUpdateSlideAlt = (index: number, alt: string) => {
    setConfig((prev) => {
      const updated = [...prev.heroImages];
      updated[index] = { ...updated[index], alt };
      return { ...prev, heroImages: updated };
    });
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const cleanedPayload: StorefrontConfig = {
        ...config,
        testimonials: (config.testimonials || []).filter(
          (t) => t.authorName.trim() || t.text.trim()
        ),
        faqs: (config.faqs || []).filter(
          (f) => f.question.trim() || f.answer.trim()
        ),
      };
      const res = await saveStorefrontSettingsAction(cleanedPayload);
      if (res.success && res.data) {
        setConfig(res.data);
        toast.success(t('settings.storefront.toastSavedPublished'));
      } else {
        toast.error(res.error || t('settings.storefront.toastSaveFailed'));
      }
    } catch (err: any) {
      toast.error(err?.message || t('settings.storefront.toastSaveUnexpected'));
    } finally {
      setIsSaving(false);
    }
  };

  const resolvedOgTitle =
    config.ogTitle.trim() || t('settings.storefront.ogTitlePlaceholder', { name: tenant.name });
  const resolvedOgDescription =
    config.ogDescription.trim() ||
    tenant.bio?.trim() ||
    t('settings.storefront.ogDescFallback', { name: tenant.name });
  const resolvedOgImage =
    config.ogImageUrl.trim() ||
    config.heroImages[0]?.url ||
    tenant.logoUrl ||
    '';

  const sourceBadgeClass = (source?: StorefrontHeroImage['source']) => {
    if (source === 'byos') return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    if (source === 'gmb') return 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30';
    return 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30';
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Action Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl border bg-card shadow-2xs">
        <div className="flex items-center gap-2.5 text-xs text-muted-foreground">
          <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
          <span>
            {t('settings.storefront.liveUrlLabel')}{' '}
            {liveStorefrontPath ? (
              <code className="font-mono text-foreground font-semibold">
                {publicBaseUrl}
                {liveStorefrontPath}
              </code>
            ) : (
              <span className="text-amber-600 font-medium">{t('settings.storefront.noSlugYet')}</span>
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {liveStorefrontPath && (
            <a
              href={liveStorefrontPath}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg border border-border bg-background text-xs font-semibold text-foreground hover:bg-accent transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{t('settings.storefront.previewLiveBtn')}</span>
            </a>
          )}

          <Button
            type="button"
            onClick={handleSave}
            disabled={isSaving || uploadingSlot !== null}
            className="h-9 px-5 text-xs font-bold gap-2"
          >
            {isSaving ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{t('common.saving')}</span>
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5" />
                <span>{t('common.saveChanges')}</span>
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Section 1: Theme & Brand Accent + Live Mini Hero Preview */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-bold flex items-center gap-2">
            <Palette className="w-5 h-5 text-primary" />
            <span>{t('settings.storefront.sec1Title')}</span>
          </CardTitle>
          <CardDescription>
            {t('settings.storefront.sec1Desc')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* 3 Theme Selector Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {STOREFRONT_THEMES.map((themeKey) => {
              const meta = STOREFRONT_THEME_CONFIG[themeKey];
              const isSelected = config.theme === themeKey;
              return (
                <button
                  key={themeKey}
                  type="button"
                  onClick={() =>
                    setConfig((prev) => ({ ...prev, theme: themeKey as StorefrontThemeId }))
                  }
                  className={cn(
                    'text-left p-4 rounded-2xl border-2 transition-all space-y-3 cursor-pointer',
                    isSelected
                      ? 'border-primary ring-2 ring-primary/20 bg-primary/5'
                      : 'border-border/80 hover:border-border bg-card'
                  )}
                >
                  {/* Visual Color Chip */}
                  <div
                    className="h-16 rounded-xl border p-3 flex flex-col justify-between"
                    style={{
                      backgroundColor: meta.previewBg,
                      borderColor: meta.previewBorder,
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className="text-[10px] font-bold uppercase tracking-wider"
                        style={{ color: meta.previewText }}
                      >
                        {t(`settings.storefront.themes.${themeKey}.tagline`)}
                      </span>
                      {isSelected && (
                        <span
                          className="w-5 h-5 rounded-full flex items-center justify-center text-[10px]"
                          style={{
                            backgroundColor: activeAccent.swatchHex,
                            color: '#09090b',
                          }}
                        >
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-10 rounded-full"
                        style={{ backgroundColor: activeAccent.swatchHex }}
                      />
                      <span
                        className="h-2.5 w-14 rounded-full opacity-35"
                        style={{ backgroundColor: meta.previewText }}
                      />
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-foreground">
                      {t(`settings.storefront.themes.${themeKey}.name`)}
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                      {t(`settings.storefront.themes.${themeKey}.description`)}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* 4 Accent Swatches */}
          <div className="space-y-2.5 pt-2 border-t border-border/60">
            <Label className="text-xs font-semibold">{t('settings.storefront.brandAccentLabel')}</Label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {STOREFRONT_ACCENT_COLORS.map((accentKey) => {
                const meta = STOREFRONT_ACCENT_CONFIG[accentKey];
                const isSelected = config.accentColor === accentKey;
                return (
                  <button
                    key={accentKey}
                    type="button"
                    onClick={() =>
                      setConfig((prev) => ({
                        ...prev,
                        accentColor: accentKey as StorefrontAccentId,
                      }))
                    }
                    className={cn(
                      'flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-all cursor-pointer',
                      isSelected
                        ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
                        : 'border-border/80 hover:bg-muted/40'
                    )}
                  >
                    <span
                      className="w-6 h-6 rounded-full shrink-0 border border-black/15 flex items-center justify-center"
                      style={{ backgroundColor: meta.swatchHex }}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5 text-white drop-shadow" />}
                    </span>
                    <span className="text-xs font-semibold text-foreground">
                      {t(`settings.storefront.accents.${accentKey}`)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Mini Hero Preview */}
          <div className="space-y-2 pt-2 border-t border-border/60">
            <Label className="text-xs font-semibold text-muted-foreground">
              {t('settings.storefront.liveMiniPreviewLabel')}
            </Label>
            <div
              className="relative rounded-2xl overflow-hidden border p-6 sm:p-8 flex flex-col items-center text-center justify-center min-h-[210px]"
              style={{
                backgroundColor: activeTheme.isDark ? '#09090b' : '#18181b',
                borderColor: activeTheme.previewBorder,
              }}
            >
              {config.heroImages[0]?.url && (
                <img
                  src={config.heroImages[0].url}
                  alt={config.heroImages[0].alt || tenant.name}
                  className="absolute inset-0 w-full h-full object-cover opacity-45"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/55 to-black/45" />
              <div className="relative z-10 max-w-xl space-y-2.5 text-white">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/20 text-[10px] font-semibold">
                  <Sparkles className={cn('w-3 h-3', activeAccent.accentTextDarkBgClass)} />
                  <span>
                    {config.heroEyebrow.trim() || t('settings.storefront.defaultHeroEyebrow')}
                  </span>
                </span>
                <h4 className="text-lg sm:text-2xl font-extrabold tracking-tight leading-snug">
                  {config.heroTitle.trim() || t('settings.storefront.defaultHeroTitle', { name: tenant.name })}
                </h4>
                <p className="text-xs text-slate-200 line-clamp-2 max-w-md mx-auto">
                  {config.heroSubtitle.trim() ||
                    tenant.bio ||
                    t('settings.storefront.defaultHeroSubtitle')}
                </p>
                <div className="pt-1 flex items-center justify-center gap-2">
                  <span
                    className={cn(
                      'inline-flex items-center px-4 py-1.5 rounded-full text-[11px] font-bold shadow',
                      activeAccent.heroPrimaryBtnClass
                    )}
                  >
                    {t('settings.storefront.defaultPrimaryCta')}
                  </span>
                  <span className="inline-flex items-center px-3.5 py-1.5 rounded-full text-[11px] font-semibold bg-white/95 text-neutral-900 border border-neutral-300">
                    {t('settings.storefront.defaultSecondaryCta')}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Section 2: Hero Banner & Slider */}
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg font-bold flex items-center gap-2">
                <ImagePlus className="w-5 h-5 text-primary" />
                <span>{t('settings.storefront.sec2Title', { count: config.heroImages.length })}</span>
              </CardTitle>
              <CardDescription>
                {t('settings.storefront.sec2Desc')}
              </CardDescription>
            </div>
            <Badge
              variant="outline"
              className={cn(
                'text-[11px] font-semibold shrink-0 gap-1.5 w-fit',
                byosCapability.canDirectUpload
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
              )}
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>{t('bookings.byosPrefix', { provider: byosCapability.providerLabel })}</span>
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Zero-Platform-Storage BYOS Status Callout */}
          <div
            className={cn(
              'p-3.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3',
              byosCapability.canDirectUpload
                ? 'bg-emerald-500/5 border-emerald-500/20 text-foreground'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-950 dark:text-amber-100'
            )}
          >
            <div className="flex items-start gap-2.5">
              {byosCapability.canDirectUpload ? (
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              )}
              <div className="space-y-0.5 leading-relaxed">
                <p className="font-semibold">
                  {byosCapability.canDirectUpload
                    ? t('settings.storefront.byosActiveTitle', { provider: byosCapability.providerLabel })
                    : t('settings.storefront.byosNotReadyTitle')}
                </p>
                <p className="text-[11px] opacity-85">{byosCapability.statusReason}</p>
              </div>
            </div>

            {!byosCapability.canDirectUpload && (
              <Link
                href="/settings/storage"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-background border border-border text-xs font-bold text-foreground hover:bg-accent shrink-0 w-fit"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span>{t('settings.storefront.connectByosBtn')}</span>
              </Link>
            )}
          </div>

          {/* Action Bar: BYOS Upload | Pick from GMB | Add URL */}
          <div className="flex flex-wrap items-center gap-2.5">
            <input
              ref={heroFileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif"
              className="hidden"
              onChange={handleHeroFileSelected}
            />
            <Button
              type="button"
              variant="default"
              size="sm"
              disabled={
                !byosCapability.canDirectUpload ||
                config.heroImages.length >= 5 ||
                uploadingSlot !== null
              }
              onClick={() => heroFileInputRef.current?.click()}
              className="gap-1.5 text-xs font-semibold"
            >
              {uploadingSlot === 'hero' ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{t('settings.storefront.uploadingByosBtn')}</span>
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5" />
                  <span>{t('settings.storefront.uploadByosBtn')}</span>
                </>
              )}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={config.heroImages.length >= 5}
              onClick={() => setGmbPickerTarget('hero')}
              className="gap-1.5 text-xs font-semibold"
            >
              <MapPin className="w-3.5 h-3.5 text-blue-500" />
              <span>{t('settings.storefront.pickGmbBtn')}</span>
              {gmb.photos.length > 0 && (
                <Badge variant="secondary" className="text-[10px] h-4 px-1.5">
                  {gmb.photos.length}
                </Badge>
              )}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={config.heroImages.length >= 5}
              onClick={() => setShowAddUrlBox((prev) => !prev)}
              className="gap-1.5 text-xs font-semibold"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>{t('settings.storefront.addImageUrlBtn')}</span>
            </Button>
          </div>

          {/* Inline Public HTTPS URL Form */}
          {showAddUrlBox && (
            <div className="p-4 rounded-xl border bg-muted/30 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-7 space-y-1">
                  <Label className="text-[11px] font-semibold">{t('settings.storefront.publicImageUrlLabel')}</Label>
                  <Input
                    value={customUrlInput}
                    onChange={(e) => setCustomUrlInput(e.target.value)}
                    placeholder="https://cdn.example.com/studio/hero-1.jpg"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="sm:col-span-5 space-y-1">
                  <Label className="text-[11px] font-semibold">{t('settings.storefront.altTextOptionalLabel')}</Label>
                  <Input
                    value={customAltInput}
                    onChange={(e) => setCustomAltInput(e.target.value)}
                    placeholder={t('settings.storefront.altTextPlaceholder')}
                    className="h-8 text-xs"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowAddUrlBox(false)}
                  className="h-8 text-xs"
                >
                  {t('common.cancel')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleAddUrlSlide}
                  className="h-8 text-xs font-semibold"
                >
                  {t('settings.storefront.addSlideBtn')}
                </Button>
              </div>
            </div>
          )}

          {/* Hero Slides List */}
          {config.heroImages.length === 0 ? (
            <div className="p-6 rounded-xl border border-dashed text-center space-y-1.5 bg-muted/20">
              <Images className="w-7 h-7 text-muted-foreground/60 mx-auto" />
              <p className="text-xs font-semibold text-foreground">
                {t('settings.storefront.noSlidesTitle')}
              </p>
              <p className="text-[11px] text-muted-foreground max-w-md mx-auto">
                {t('settings.storefront.noSlidesDesc')}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {config.heroImages.map((slide, index) => (
                <div
                  key={`${slide.url}-${index}`}
                  className="p-3 rounded-xl border bg-card flex flex-col sm:flex-row sm:items-center gap-3"
                >
                  <div className="relative w-full sm:w-32 h-24 sm:h-20 rounded-lg overflow-hidden border bg-muted shrink-0">
                    <img
                      src={slide.url}
                      alt={slide.alt || `Hero slide ${index + 1}`}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-1.5 left-1.5 bg-black/70 text-white text-[10px] font-bold px-1.5 py-0.5 rounded">
                      #{index + 1}
                    </span>
                  </div>

                  <div className="flex-1 space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-[10px] font-bold uppercase',
                          sourceBadgeClass(slide.source)
                        )}
                      >
                        {slide.source}
                      </Badge>
                      <span className="text-[11px] text-muted-foreground truncate">
                        {slide.url}
                      </span>
                    </div>

                    <Input
                      value={slide.alt || ''}
                      onChange={(e) => handleUpdateSlideAlt(index, e.target.value)}
                      placeholder={t('settings.storefront.slideAltPlaceholder')}
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="flex sm:flex-col items-center gap-1 shrink-0">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={index === 0}
                      onClick={() => handleMoveSlide(index, -1)}
                      className="h-7 w-7 p-0"
                      title={t('settings.storefront.moveUpTitle')}
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={index === config.heroImages.length - 1}
                      onClick={() => handleMoveSlide(index, 1)}
                      className="h-7 w-7 p-0"
                      title={t('settings.storefront.moveDownTitle')}
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRemoveSlide(index)}
                      className="h-7 w-7 p-0 text-rose-600 hover:text-rose-700 hover:bg-rose-500/10"
                      title={t('settings.storefront.removeSlideTitle')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Optional Hero Copy Overrides */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-border/60">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{t('settings.storefront.heroEyebrowLabel')}</Label>
              <Input
                value={config.heroEyebrow}
                onChange={(e) => setConfig((prev) => ({ ...prev, heroEyebrow: e.target.value }))}
                placeholder={t('settings.storefront.defaultHeroEyebrow')}
                maxLength={80}
                className="text-xs h-9"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{t('settings.storefront.heroTitleLabel')}</Label>
              <Input
                value={config.heroTitle}
                onChange={(e) => setConfig((prev) => ({ ...prev, heroTitle: e.target.value }))}
                placeholder={t('settings.storefront.defaultHeroTitle', { name: tenant.name })}
                maxLength={140}
                className="text-xs h-9"
              />
              <p className="text-[11px] text-muted-foreground">
                {t('settings.storefront.heroTitleHint')}
              </p>
            </div>
            <div className="md:col-span-2 space-y-1.5">
              <Label className="text-xs font-semibold">{t('settings.storefront.heroSubtitleLabel')}</Label>
              <Textarea
                rows={2}
                value={config.heroSubtitle}
                onChange={(e) => setConfig((prev) => ({ ...prev, heroSubtitle: e.target.value }))}
                placeholder={
                  tenant.bio ||
                  t('settings.storefront.defaultHeroSubtitleLong')
                }
                maxLength={320}
                className="text-xs resize-none"
              />
              <p className="text-[11px] text-muted-foreground">
                {t('settings.storefront.heroSubtitleHint')}
              </p>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{t('settings.storefront.foundedYearLabel')}</Label>
              <Input
                type="number"
                min={1950}
                max={2035}
                value={config.foundedYear ?? ''}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  const parsed = raw ? Math.trunc(Number(raw)) : null;
                  setConfig((prev) => ({
                    ...prev,
                    foundedYear: parsed && Number.isFinite(parsed) ? parsed : null,
                  }));
                }}
                placeholder="e.g., 2016"
                className="text-xs h-9"
              />
              <p className="text-[11px] text-muted-foreground">
                {t('settings.storefront.foundedYearHint')}
              </p>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{t('settings.storefront.serviceAreasLabel')}</Label>
              <Input
                value={config.serviceAreas || ''}
                onChange={(e) => setConfig((prev) => ({ ...prev, serviceAreas: e.target.value }))}
                placeholder={t('settings.storefront.serviceAreasPlaceholder')}
                maxLength={120}
                className="text-xs h-9"
              />
              <p className="text-[11px] text-muted-foreground">
                {t('settings.storefront.serviceAreasHint')}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Section 3: Why Choose Us Section Toggle */}
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg font-bold flex items-center gap-2">
                <Award className="w-5 h-5 text-amber-500" />
                <span>{t('settings.storefront.sec3Title')}</span>
              </CardTitle>
              <CardDescription>
                {t('settings.storefront.sec3Desc')}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <Label htmlFor="toggle-why-choose-us" className="text-xs font-semibold">
                {config.showWhyChooseUs ? t('settings.storefront.shownOnStorefront') : t('settings.storefront.hiddenBadge')}
              </Label>
              <Switch
                id="toggle-why-choose-us"
                checked={config.showWhyChooseUs}
                onCheckedChange={(checked) =>
                  setConfig((prev) => ({ ...prev, showWhyChooseUs: checked }))
                }
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {commitmentTenets.map((tenet, idx) => (
              <div
                key={`tenet-preview-${idx}`}
                className={cn(
                  'p-3.5 rounded-xl border bg-muted/20 flex items-start gap-2.5',
                  !config.showWhyChooseUs && 'opacity-50'
                )}
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed">
                  <div className="font-bold text-foreground">{tenet.title}</div>
                  {tenet.description && (
                    <div className="text-muted-foreground mt-0.5">{tenet.description}</div>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-border/60 text-xs">
            <span className="text-muted-foreground">
              {t('settings.storefront.tenetsSharedHint')}
            </span>
            <Link
              href="/settings/tenant"
              className="font-semibold text-primary hover:underline inline-flex items-center gap-1"
            >
              <span>{t('settings.storefront.editTenetsLink')}</span>
              <ExternalLink className="w-3 h-3" />
            </Link>
          </div>
        </CardContent>
      </Card>

      {/* Section 4: WhatsApp / Social Share Preview */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-bold flex items-center gap-2">
            <Share2 className="w-5 h-5 text-emerald-500" />
            <span>{t('settings.storefront.sec4Title')}</span>
          </CardTitle>
          <CardDescription>
            {t('settings.storefront.sec4Desc')}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Inputs */}
          <div className="lg:col-span-7 space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{t('settings.storefront.ogTitleLabel')}</Label>
              <Input
                value={config.ogTitle}
                onChange={(e) => setConfig((prev) => ({ ...prev, ogTitle: e.target.value }))}
                placeholder={t('settings.storefront.ogTitlePlaceholder', { name: tenant.name })}
                maxLength={120}
                className="text-xs h-9"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{t('settings.storefront.ogDescLabel')}</Label>
              <Textarea
                rows={2}
                value={config.ogDescription}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, ogDescription: e.target.value }))
                }
                placeholder={
                  tenant.bio ||
                  t('settings.storefront.ogDescPlaceholder', { name: tenant.name })
                }
                maxLength={260}
                className="text-xs resize-none"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">{t('settings.storefront.ogImageLabel')}</Label>
              <Input
                value={config.ogImageUrl}
                onChange={(e) => setConfig((prev) => ({ ...prev, ogImageUrl: e.target.value }))}
                placeholder={t('settings.storefront.ogImagePlaceholder')}
                className="text-xs h-9"
              />

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={ogFileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  className="hidden"
                  onChange={handleOgFileSelected}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!byosCapability.canDirectUpload || uploadingSlot !== null}
                  onClick={() => ogFileInputRef.current?.click()}
                  className="h-8 text-xs gap-1.5"
                >
                  {uploadingSlot === 'og' ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{t('settings.storefront.uploadingBtn')}</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-3.5 h-3.5" />
                      <span>{t('settings.storefront.uploadOgBtn')}</span>
                    </>
                  )}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setGmbPickerTarget('og')}
                  className="h-8 text-xs gap-1.5"
                >
                  <MapPin className="w-3.5 h-3.5 text-blue-500" />
                  <span>{t('settings.storefront.pickGmbShortBtn')}</span>
                </Button>

                {config.ogImageUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setConfig((prev) => ({ ...prev, ogImageUrl: '' }))}
                    className="h-8 text-xs text-muted-foreground"
                  >
                    {t('settings.storefront.clearOgBtn')}
                  </Button>
                )}
              </div>

              {(config.ogImageUrl.includes('/api/gmb/photo') ||
                config.ogImageUrl.includes('drive.google.com')) && (
                <p className="text-[11px] text-muted-foreground flex items-start gap-1.5">
                  <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-blue-500" />
                  <span>
                    {t('settings.storefront.ogCrawlerHint')}
                  </span>
                </p>
              )}
            </div>
          </div>

          {/* Right Live WhatsApp Card Preview */}
          <div className="lg:col-span-5 space-y-2">
            <Label className="text-xs font-semibold text-muted-foreground">
              {t('settings.storefront.liveWhatsappPreviewLabel')}
            </Label>
            <div className="rounded-2xl p-3 bg-[#e7ffdb] dark:bg-emerald-950/50 border border-emerald-500/20 max-w-sm">
              <div className="rounded-xl overflow-hidden bg-background border border-border/80 shadow-xs">
                {resolvedOgImage ? (
                  <div className="aspect-video w-full bg-muted overflow-hidden">
                    <img
                      src={resolvedOgImage}
                      alt={resolvedOgTitle}
                      className="w-full h-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="aspect-video w-full bg-muted flex items-center justify-center text-xs text-muted-foreground">
                    {t('settings.storefront.noPreviewImage')}
                  </div>
                )}
                <div className="p-3 space-y-1">
                  <div className="text-xs font-bold text-foreground line-clamp-1">
                    {resolvedOgTitle}
                  </div>
                  <div className="text-[11px] text-muted-foreground line-clamp-2 leading-snug">
                    {resolvedOgDescription}
                  </div>
                  <div className="text-[10px] text-muted-foreground font-mono pt-0.5 truncate">
                    {publicBaseUrl.replace(/^https?:\/\//, '')}
                    {liveStorefrontPath || '/your-studio'}
                  </div>
                </div>
              </div>
              <div className="text-xs text-emerald-900 dark:text-emerald-200 mt-2 px-1 font-medium">
                {publicBaseUrl}
                {liveStorefrontPath || '/your-studio'}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Section 5: Read-Only GMB Integration Status Strip */}
      <div className="p-4 rounded-2xl border bg-card/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <MapPin className="w-4 h-4" />
          </div>
          <div className="text-xs space-y-0.5">
            <div className="font-bold text-foreground flex items-center gap-2">
              <span>{t('settings.storefront.gmbStatusTitle')}</span>
              <Badge
                variant="outline"
                className={cn(
                  'text-[10px]',
                  gmb.connected
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-border text-muted-foreground'
                )}
              >
                {gmb.connected ? t('settings.storefront.gmbConnectedBadge') : t('settings.storefront.gmbNotConnectedBadge')}
              </Badge>
            </div>
            <p className="text-muted-foreground">
              {gmb.connected
                ? t('settings.storefront.gmbConnectedSummary', {
                    count: gmb.photos.length,
                    rating: gmb.rating ? ` (${gmb.rating.toFixed(1)} ★)` : '',
                  })
                : t('settings.storefront.gmbDisconnectedSummary')}
            </p>
          </div>
        </div>

        <Link
          href="/settings/tenant"
          className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-lg border border-border bg-background hover:bg-accent transition-colors shrink-0 w-fit"
        >
          <span>{t('settings.storefront.manageGmbBtn')}</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Section 6: Published Client Testimonials Carousel */}
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg font-bold flex items-center gap-2">
                <Star className="w-5 h-5 text-amber-500" />
                <span>{t('settings.storefront.sec5Title')}</span>
              </CardTitle>
              <CardDescription>
                {t('settings.storefront.sec5Desc')}
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={(config.testimonials || []).length >= 12}
              onClick={() =>
                setConfig((prev) => ({
                  ...prev,
                  testimonials: [
                    ...(prev.testimonials || []),
                    {
                      id: `t-${Date.now()}`,
                      authorName: '',
                      eventType: 'Wedding',
                      rating: 5,
                      text: '',
                      dateLabel: '',
                      published: true,
                    },
                  ],
                }))
              }
              className="h-8 text-xs gap-1.5 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('settings.storefront.addTestimonialBtn')}</span>
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {(config.testimonials || []).length === 0 ? (
            <div className="p-5 rounded-xl border border-dashed text-center text-xs text-muted-foreground bg-muted/20">
              {t('settings.storefront.noTestimonialsHint')}
            </div>
          ) : (
            (config.testimonials || []).map((item, idx) => (
              <div
                key={item.id || `testimonial-${idx}`}
                className="p-4 rounded-xl border bg-card/70 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-foreground">
                    {t('settings.storefront.testimonialNum', { num: idx + 1 })}
                  </span>
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-2">
                      <Label className="text-[11px] text-muted-foreground">
                        {item.published !== false ? t('settings.storefront.publishedLabel') : t('settings.storefront.draftLabel')}
                      </Label>
                      <Switch
                        checked={item.published !== false}
                        onCheckedChange={(checked) =>
                          setConfig((prev) => {
                            const updated = [...(prev.testimonials || [])];
                            updated[idx] = { ...updated[idx], published: checked };
                            return { ...prev, testimonials: updated };
                          })
                        }
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setConfig((prev) => ({
                          ...prev,
                          testimonials: (prev.testimonials || []).filter((_, i) => i !== idx),
                        }))
                      }
                      className="h-7 w-7 p-0 text-rose-600 hover:text-rose-700 hover:bg-rose-500/10"
                      title={t('settings.storefront.removeTestimonialTitle')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <Input
                    value={item.authorName}
                    onChange={(e) =>
                      setConfig((prev) => {
                        const updated = [...(prev.testimonials || [])];
                        updated[idx] = { ...updated[idx], authorName: e.target.value };
                        return { ...prev, testimonials: updated };
                      })
                    }
                    placeholder={t('settings.storefront.clientNamePlaceholder')}
                    className="h-8 text-xs"
                  />
                  <Input
                    value={item.eventType || ''}
                    onChange={(e) =>
                      setConfig((prev) => {
                        const updated = [...(prev.testimonials || [])];
                        updated[idx] = { ...updated[idx], eventType: e.target.value };
                        return { ...prev, testimonials: updated };
                      })
                    }
                    placeholder={t('settings.storefront.eventPlaceholder')}
                    className="h-8 text-xs"
                  />
                  <Input
                    value={item.dateLabel || ''}
                    onChange={(e) =>
                      setConfig((prev) => {
                        const updated = [...(prev.testimonials || [])];
                        updated[idx] = { ...updated[idx], dateLabel: e.target.value };
                        return { ...prev, testimonials: updated };
                      })
                    }
                    placeholder={t('settings.storefront.monthYearPlaceholder')}
                    className="h-8 text-xs"
                  />
                  <select
                    value={item.rating ?? 5}
                    onChange={(e) =>
                      setConfig((prev) => {
                        const updated = [...(prev.testimonials || [])];
                        updated[idx] = { ...updated[idx], rating: Number(e.target.value) };
                        return { ...prev, testimonials: updated };
                      })
                    }
                    className="h-8 rounded-md border border-input bg-background px-2.5 text-xs"
                  >
                    {[5, 4, 3, 2, 1].map((r) => (
                      <option key={r} value={r}>
                        {r > 1
                          ? t('settings.storefront.starPlural', { count: r })
                          : t('settings.storefront.starSingle', { count: r })}
                      </option>
                    ))}
                  </select>
                </div>

                <Textarea
                  rows={2}
                  value={item.text}
                  onChange={(e) =>
                    setConfig((prev) => {
                      const updated = [...(prev.testimonials || [])];
                      updated[idx] = { ...updated[idx], text: e.target.value };
                      return { ...prev, testimonials: updated };
                    })
                  }
                  placeholder={t('settings.storefront.quotePlaceholder')}
                  maxLength={1000}
                  className="text-xs resize-none"
                />
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Section 7: Storefront FAQ Accordion */}
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg font-bold flex items-center gap-2">
                <HelpCircle className="w-5 h-5 text-primary" />
                <span>{t('settings.storefront.sec6Title')}</span>
              </CardTitle>
              <CardDescription>
                {t('settings.storefront.sec6Desc')}
              </CardDescription>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <div className="flex items-center gap-2">
                <Label htmlFor="toggle-faq-section" className="text-xs font-semibold">
                  {config.showFaq !== false ? t('settings.storefront.shownBadge') : t('settings.storefront.hiddenBadge')}
                </Label>
                <Switch
                  id="toggle-faq-section"
                  checked={config.showFaq !== false}
                  onCheckedChange={(checked) =>
                    setConfig((prev) => ({ ...prev, showFaq: checked }))
                  }
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={(config.faqs || []).length >= 10}
                onClick={() =>
                  setConfig((prev) => ({
                    ...prev,
                    faqs: [
                      ...(prev.faqs || []),
                      {
                        id: `faq-${Date.now()}`,
                        question: '',
                        answer: '',
                      },
                    ],
                  }))
                }
                className="h-8 text-xs gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('settings.storefront.addCustomFaqBtn')}</span>
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {(config.faqs || []).length === 0 ? (
            <div className="p-4 rounded-xl border border-dashed text-xs text-muted-foreground bg-muted/20">
              {t('settings.storefront.defaultFaqsNotice', { name: tenant.name })}
            </div>
          ) : (
            (config.faqs || []).map((faq, idx) => (
              <div key={faq.id || `faq-${idx}`} className="p-4 rounded-xl border bg-card/70 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-foreground">
                    {t('settings.storefront.faqNum', { num: idx + 1 })}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setConfig((prev) => ({
                        ...prev,
                        faqs: (prev.faqs || []).filter((_, i) => i !== idx),
                      }))
                    }
                    className="h-7 w-7 p-0 text-rose-600 hover:text-rose-700 hover:bg-rose-500/10"
                    title={t('settings.storefront.removeFaqTitle')}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
                <Input
                  value={faq.question}
                  onChange={(e) =>
                    setConfig((prev) => {
                      const updated = [...(prev.faqs || [])];
                      updated[idx] = { ...updated[idx], question: e.target.value };
                      return { ...prev, faqs: updated };
                    })
                  }
                  placeholder={t('settings.storefront.questionPlaceholder')}
                  maxLength={220}
                  className="h-8 text-xs font-medium"
                />
                <Textarea
                  rows={2}
                  value={faq.answer}
                  onChange={(e) =>
                    setConfig((prev) => {
                      const updated = [...(prev.faqs || [])];
                      updated[idx] = { ...updated[idx], answer: e.target.value };
                      return { ...prev, faqs: updated };
                    })
                  }
                  placeholder={t('settings.storefront.answerPlaceholder')}
                  maxLength={1500}
                  className="text-xs resize-none"
                />
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Bottom Sticky Save */}
      <div className="flex items-center justify-end gap-3">
        {liveStorefrontPath && (
          <a
            href={liveStorefrontPath}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg border border-border bg-background text-xs font-semibold text-foreground hover:bg-accent transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>{t('settings.storefront.previewLiveBtn')}</span>
          </a>
        )}
        <Button
          type="button"
          onClick={handleSave}
          disabled={isSaving || uploadingSlot !== null}
          className="h-10 px-6 text-xs font-bold gap-2"
        >
          {isSaving ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{t('settings.storefront.savingStorefrontBtn')}</span>
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              <span>{t('common.saveChanges')}</span>
            </>
          )}
        </Button>
      </div>

      {/* GMB Photo Picker Dialog (Additive Read-Only Reuse) */}
      <Dialog
        open={gmbPickerTarget !== null}
        onOpenChange={(open) => {
          if (!open) setGmbPickerTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MapPin className="w-5 h-5 text-blue-500" />
              <span>
                {gmbPickerTarget === 'og'
                  ? t('settings.storefront.gmbOgTitle')
                  : t('settings.storefront.gmbHeroTitle')}
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              {t('settings.storefront.gmbPickerDesc')}
            </DialogDescription>
          </DialogHeader>

          <div className="p-3 rounded-xl border border-blue-500/20 bg-blue-500/5 text-[11px] text-muted-foreground flex items-start gap-2">
            <Info className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
            <span>
              {t('settings.storefront.gmbProxyNotice')}
            </span>
          </div>

          {!gmb.connected ? (
            <div className="py-10 text-center space-y-3 border border-dashed rounded-xl bg-muted/20">
              <MapPin className="w-8 h-8 text-muted-foreground/60 mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  {t('settings.storefront.gmbNotConnectedTitle')}
                </p>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  {t('settings.storefront.gmbNotConnectedDesc')}
                </p>
              </div>
              <Link
                href="/settings/tenant"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold"
              >
                <span>{t('settings.storefront.connectGmbTenantBtn')}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : gmb.photos.length === 0 ? (
            <div className="py-10 text-center space-y-2 border border-dashed rounded-xl bg-muted/20">
              <Images className="w-8 h-8 text-muted-foreground/60 mx-auto" />
              <p className="text-sm font-semibold text-foreground">
                {t('settings.storefront.gmbNoPhotosTitle')}
              </p>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                {t('settings.storefront.gmbNoPhotosDesc')}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
              {gmb.photos.map((photo) => {
                const alreadyInHero =
                  gmbPickerTarget === 'hero' &&
                  config.heroImages.some((item) => item.url === photo.url);
                const isSelectedOg =
                  gmbPickerTarget === 'og' && config.ogImageUrl === photo.url;
                const isSelected = alreadyInHero || isSelectedOg;

                return (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => handlePickGmbPhoto(photo.url, photo.attribution)}
                    className={cn(
                      'group relative aspect-video rounded-xl overflow-hidden border-2 transition-all text-left cursor-pointer',
                      isSelected
                        ? 'border-primary ring-2 ring-primary/30'
                        : 'border-border hover:border-primary/60'
                    )}
                  >
                    <img
                      src={photo.url}
                      alt={photo.attribution || 'Google Business photo'}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-2 text-[10px] text-white truncate">
                      {photo.attribution || 'Google Business Photo'}
                    </div>
                    {isSelected && (
                      <span className="absolute top-2 right-2 w-6 h-6 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow">
                        <Check className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
