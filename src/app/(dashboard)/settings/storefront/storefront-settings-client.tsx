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
      toast.error('Please upload a JPEG, PNG, WebP, or AVIF image.');
      return null;
    }
    if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
      toast.error('Image file size must be under 5 MB.');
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
        toast.error(initRes.error || 'Could not initialize BYOS upload.');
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
          xhr.onerror = () => reject(new Error('Network error during direct BYOS upload (check bucket CORS).'));
          xhr.send(file);
        }
      );

      if (uploadResponse.status < 200 || uploadResponse.status >= 300) {
        toast.error(`BYOS upload rejected (HTTP ${uploadResponse.status}). Check your storage CORS/permissions.`);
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
        toast.error('Upload succeeded, but failed to extract a valid public image reference.');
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
        toast.error(finRes.error || 'Failed to finalize uploaded image.');
        return null;
      }

      return finRes.data;
    } catch (err: any) {
      toast.error(err?.message || 'Unexpected error uploading image to BYOS.');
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
      toast.error('Maximum 5 hero slider photos allowed.');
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
    toast.success('Hero photo uploaded to your BYOS storage. Click Save Changes to publish.');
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
    toast.success('WhatsApp OG preview uploaded to your BYOS storage. Click Save Changes to publish.');
  };

  const handleAddUrlSlide = () => {
    if (config.heroImages.length >= 5) {
      toast.error('Maximum 5 hero slider photos allowed.');
      return;
    }
    const trimmedUrl = customUrlInput.trim();
    if (!isSafeStorefrontImageUrl(trimmedUrl)) {
      toast.error('Please enter a valid public https:// image URL.');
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
    toast.success('Image URL added to Hero Slider.');
  };

  const handlePickGmbPhoto = (photoUrl: string, attribution?: string | null) => {
    if (gmbPickerTarget === 'og') {
      setConfig((prev) => ({
        ...prev,
        ogImageUrl: photoUrl,
      }));
      setGmbPickerTarget(null);
      toast.success('Selected Google Business photo for WhatsApp OG preview.');
      return;
    }

    if (config.heroImages.length >= 5) {
      toast.error('Maximum 5 hero slider photos allowed.');
      return;
    }

    if (config.heroImages.some((img) => img.url === photoUrl)) {
      toast.info('This photo is already in your Hero Slider.');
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
    toast.success('Added Google Business photo to Hero Slider.');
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
        toast.success('Storefront settings saved and published!');
      } else {
        toast.error(res.error || 'Failed to save storefront settings.');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Unexpected error saving storefront settings.');
    } finally {
      setIsSaving(false);
    }
  };

  const resolvedOgTitle =
    config.ogTitle.trim() || `${tenant.name} | Photography & Cinema Studio`;
  const resolvedOgDescription =
    config.ogDescription.trim() ||
    tenant.bio?.trim() ||
    `Welcome to the official portfolio and booking portal for ${tenant.name}.`;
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
            Live Storefront URL:{' '}
            {liveStorefrontPath ? (
              <code className="font-mono text-foreground font-semibold">
                {publicBaseUrl}
                {liveStorefrontPath}
              </code>
            ) : (
              <span className="text-amber-600 font-medium">No studio slug set yet</span>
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
              <span>Preview Live Storefront</span>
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
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5" />
                <span>Save Changes</span>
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
            <span>1. Theme &amp; Brand Accent</span>
          </CardTitle>
          <CardDescription>
            Choose a cohesive palette and brand highlight for your public storefront, buttons, and Google review cards.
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
                        {meta.tagline}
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
                    <h3 className="text-sm font-bold text-foreground">{meta.name}</h3>
                    <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                      {meta.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* 4 Accent Swatches */}
          <div className="space-y-2.5 pt-2 border-t border-border/60">
            <Label className="text-xs font-semibold">Brand Accent Swatch</Label>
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
                    <span className="text-xs font-semibold text-foreground">{meta.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Mini Hero Preview */}
          <div className="space-y-2 pt-2 border-t border-border/60">
            <Label className="text-xs font-semibold text-muted-foreground">
              Live Mini Hero Preview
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
                    {config.heroEyebrow.trim() || 'Award-Winning Wedding & Portrait Visuals'}
                  </span>
                </span>
                <h4 className="text-lg sm:text-2xl font-extrabold tracking-tight leading-snug">
                  {config.heroTitle.trim() || `Capturing Timeless Moments With ${tenant.name}`}
                </h4>
                <p className="text-xs text-slate-200 line-clamp-2 max-w-md mx-auto">
                  {config.heroSubtitle.trim() ||
                    tenant.bio ||
                    'Handcrafted wedding cinematography, candid imagery, and heirloom photo albums.'}
                </p>
                <div className="pt-1 flex items-center justify-center gap-2">
                  <span
                    className={cn(
                      'inline-flex items-center px-4 py-1.5 rounded-full text-[11px] font-bold shadow',
                      activeAccent.heroPrimaryBtnClass
                    )}
                  >
                    Book Your Shoot / Get a Quote
                  </span>
                  <span className="inline-flex items-center px-3.5 py-1.5 rounded-full text-[11px] font-semibold bg-white/95 text-neutral-900 border border-neutral-300">
                    Moments on Google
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
                <span>2. Hero Banner &amp; Cross-Fade Slider ({config.heroImages.length}/5)</span>
              </CardTitle>
              <CardDescription>
                Upload directly to your connected BYOS cloud storage, reuse your live Google Business photos, or paste a public HTTPS URL.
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
              <span>BYOS: {byosCapability.providerLabel}</span>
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
                    ? `Zero-Platform-Storage Active (${byosCapability.providerLabel})`
                    : 'BYOS Public Upload Not Ready'}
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
                <span>Connect BYOS Storage</span>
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
                  <span>Uploading to BYOS...</span>
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload to My Storage (BYOS)</span>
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
              <span>Pick from Google (GMB)</span>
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
              <span>Add Image URL</span>
            </Button>
          </div>

          {/* Inline Public HTTPS URL Form */}
          {showAddUrlBox && (
            <div className="p-4 rounded-xl border bg-muted/30 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-7 space-y-1">
                  <Label className="text-[11px] font-semibold">Public Image URL (https://) *</Label>
                  <Input
                    value={customUrlInput}
                    onChange={(e) => setCustomUrlInput(e.target.value)}
                    placeholder="https://cdn.example.com/studio/hero-1.jpg"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="sm:col-span-5 space-y-1">
                  <Label className="text-[11px] font-semibold">Alt Text (Optional)</Label>
                  <Input
                    value={customAltInput}
                    onChange={(e) => setCustomAltInput(e.target.value)}
                    placeholder="e.g. Royal Palace Wedding Entry"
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
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleAddUrlSlide}
                  className="h-8 text-xs font-semibold"
                >
                  Add Slide
                </Button>
              </div>
            </div>
          )}

          {/* Hero Slides List */}
          {config.heroImages.length === 0 ? (
            <div className="p-6 rounded-xl border border-dashed text-center space-y-1.5 bg-muted/20">
              <Images className="w-7 h-7 text-muted-foreground/60 mx-auto" />
              <p className="text-xs font-semibold text-foreground">
                No custom Hero Slider photos selected
              </p>
              <p className="text-[11px] text-muted-foreground max-w-md mx-auto">
                When empty, the storefront displays its default theme background. Add up to 5 photos using BYOS upload, Google Business photos, or HTTPS URLs.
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
                      placeholder="Image alt description (for accessibility & SEO)"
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
                      title="Move up"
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
                      title="Move down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRemoveSlide(index)}
                      className="h-7 w-7 p-0 text-rose-600 hover:text-rose-700 hover:bg-rose-500/10"
                      title="Remove slide"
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
              <Label className="text-xs font-semibold">Hero Eyebrow Pill (Optional)</Label>
              <Input
                value={config.heroEyebrow}
                onChange={(e) => setConfig((prev) => ({ ...prev, heroEyebrow: e.target.value }))}
                placeholder="Award-Winning Wedding & Portrait Visuals"
                maxLength={80}
                className="text-xs h-9"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Hero Main Heading (Optional)</Label>
              <Input
                value={config.heroTitle}
                onChange={(e) => setConfig((prev) => ({ ...prev, heroTitle: e.target.value }))}
                placeholder={`Capturing Timeless Moments With ${tenant.name}`}
                maxLength={140}
                className="text-xs h-9"
              />
              <p className="text-[11px] text-muted-foreground">
                Leave blank to default to studio name heading automatically.
              </p>
            </div>
            <div className="md:col-span-2 space-y-1.5">
              <Label className="text-xs font-semibold">Hero Subtitle / Tagline (Optional)</Label>
              <Textarea
                rows={2}
                value={config.heroSubtitle}
                onChange={(e) => setConfig((prev) => ({ ...prev, heroSubtitle: e.target.value }))}
                placeholder={
                  tenant.bio ||
                  'Handcrafted wedding cinematography, candid imagery, and heirloom photo albums curated for modern couples.'
                }
                maxLength={320}
                className="text-xs resize-none"
              />
              <p className="text-[11px] text-muted-foreground">
                Leave blank to automatically display your studio bio from Tenant Settings.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Studio Founded Year (Optional Trust Metric)</Label>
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
                Shows verified years of experience alongside real package counts &amp; Google rating.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Coverage Regions / Service Areas (Optional)</Label>
              <Input
                value={config.serviceAreas || ''}
                onChange={(e) => setConfig((prev) => ({ ...prev, serviceAreas: e.target.value }))}
                placeholder="e.g., Pune, Mumbai & Destination"
                maxLength={120}
                className="text-xs h-9"
              />
              <p className="text-[11px] text-muted-foreground">
                Leave blank to display your Studio City &amp; State from Tenant Settings.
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
                <span>3. Why Choose Us / Craft Pillars</span>
              </CardTitle>
              <CardDescription>
                Control visibility of your studio&apos;s Commitment &amp; Craft Tenets grid on the public storefront.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <Label htmlFor="toggle-why-choose-us" className="text-xs font-semibold">
                {config.showWhyChooseUs ? 'Shown on Storefront' : 'Hidden'}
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
              Tenets are shared cleanly across your quotations and storefront.
            </span>
            <Link
              href="/settings/tenant"
              className="font-semibold text-primary hover:underline inline-flex items-center gap-1"
            >
              <span>Edit Tenets in Studio Settings</span>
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
            <span>4. WhatsApp &amp; Social Share Preview (OpenGraph)</span>
          </CardTitle>
          <CardDescription>
            Customize how your studio storefront link renders when shared on WhatsApp, Instagram DMs, or Facebook.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Inputs */}
          <div className="lg:col-span-7 space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Share Title (`og:title`)</Label>
              <Input
                value={config.ogTitle}
                onChange={(e) => setConfig((prev) => ({ ...prev, ogTitle: e.target.value }))}
                placeholder={`${tenant.name} | Photography & Cinema Studio`}
                maxLength={120}
                className="text-xs h-9"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Share Description (`og:description`)</Label>
              <Textarea
                rows={2}
                value={config.ogDescription}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, ogDescription: e.target.value }))
                }
                placeholder={
                  tenant.bio ||
                  `Explore wedding galleries, signature packages, and check availability with ${tenant.name}.`
                }
                maxLength={260}
                className="text-xs resize-none"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Preview Thumbnail (`og:image`)</Label>
              <Input
                value={config.ogImageUrl}
                onChange={(e) => setConfig((prev) => ({ ...prev, ogImageUrl: e.target.value }))}
                placeholder="https://... (leave blank to use 1st Hero image or studio logo)"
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
                      <span>Uploading...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload OG Image (BYOS)</span>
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
                  <span>Pick from GMB</span>
                </Button>

                {config.ogImageUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setConfig((prev) => ({ ...prev, ogImageUrl: '' }))}
                    className="h-8 text-xs text-muted-foreground"
                  >
                    Clear Custom OG Image
                  </Button>
                )}
              </div>

              {(config.ogImageUrl.includes('/api/gmb/photo') ||
                config.ogImageUrl.includes('drive.google.com')) && (
                <p className="text-[11px] text-muted-foreground flex items-start gap-1.5">
                  <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-blue-500" />
                  <span>
                    For fastest, permanent WhatsApp link crawler previews, Cloudflare R2 Public URLs or direct static HTTPS image links are recommended.
                  </span>
                </p>
              )}
            </div>
          </div>

          {/* Right Live WhatsApp Card Preview */}
          <div className="lg:col-span-5 space-y-2">
            <Label className="text-xs font-semibold text-muted-foreground">
              Live WhatsApp Link Preview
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
                    No preview image configured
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
              <span>Google Business Profile Integration</span>
              <Badge
                variant="outline"
                className={cn(
                  'text-[10px]',
                  gmb.connected
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-border text-muted-foreground'
                )}
              >
                {gmb.connected ? 'Connected' : 'Not Connected'}
              </Badge>
            </div>
            <p className="text-muted-foreground">
              {gmb.connected
                ? `Photos (${gmb.photos.length}) & Reviews${
                    gmb.rating ? ` (${gmb.rating.toFixed(1)} ★)` : ''
                  } automatically stay live on your Storefront via your existing GMB connection.`
                : 'Connect your Google Business Profile to stream live Moments & Verified Reviews onto your Storefront.'}
            </p>
          </div>
        </div>

        <Link
          href="/settings/tenant"
          className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-lg border border-border bg-background hover:bg-accent transition-colors shrink-0 w-fit"
        >
          <span>Manage GMB in Tenant Settings</span>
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
                <span>5. Client Testimonials Carousel</span>
              </CardTitle>
              <CardDescription>
                Add verified client testimonials to appear in the Storefront Reviews Carousel alongside synced Google reviews. When zero reviews exist, the section stays hidden automatically.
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
              <span>Add Testimonial</span>
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {(config.testimonials || []).length === 0 ? (
            <div className="p-5 rounded-xl border border-dashed text-center text-xs text-muted-foreground bg-muted/20">
              No custom client testimonials added yet. Synced Google Business reviews still appear automatically when connected.
            </div>
          ) : (
            (config.testimonials || []).map((item, idx) => (
              <div
                key={item.id || `testimonial-${idx}`}
                className="p-4 rounded-xl border bg-card/70 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-foreground">
                    Testimonial #{idx + 1}
                  </span>
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-2">
                      <Label className="text-[11px] text-muted-foreground">
                        {item.published !== false ? 'Published' : 'Draft'}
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
                      title="Remove testimonial"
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
                    placeholder="Client Name *"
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
                    placeholder="Event (e.g., Wedding)"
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
                    placeholder="Month / Year (e.g., Nov 2026)"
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
                        {r} Star{r > 1 ? 's' : ''}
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
                  placeholder="Client review quote (minimum 8 characters) *"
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
                <span>6. Storefront Frequently Asked Questions (FAQ)</span>
              </CardTitle>
              <CardDescription>
                Address common booking questions right above your Inquiry Form. Leave empty to display studio-tailored default photography FAQs automatically.
              </CardDescription>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <div className="flex items-center gap-2">
                <Label htmlFor="toggle-faq-section" className="text-xs font-semibold">
                  {config.showFaq !== false ? 'Shown' : 'Hidden'}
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
                <span>Add Custom FAQ</span>
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {(config.faqs || []).length === 0 ? (
            <div className="p-4 rounded-xl border border-dashed text-xs text-muted-foreground bg-muted/20">
              Using studio-neutral default FAQs personalized with <strong>{tenant.name}</strong> (advance confirmation, delivery milestones, travel, custom packages, proofing, rescheduling). Add custom Q&amp;As above to override them.
            </div>
          ) : (
            (config.faqs || []).map((faq, idx) => (
              <div key={faq.id || `faq-${idx}`} className="p-4 rounded-xl border bg-card/70 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-foreground">FAQ #{idx + 1}</span>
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
                    title="Remove FAQ"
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
                  placeholder="Question (min 4 characters) *"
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
                  placeholder="Clear, concise answer (min 8 characters) *"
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
            <span>Preview Live Storefront</span>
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
              <span>Saving Storefront...</span>
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              <span>Save Changes</span>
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
                  ? 'Select WhatsApp Preview Image from Google Business'
                  : 'Add Hero Slider Photos from Google Business'}
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              Reuse photos already fetched from your connected Google Business Profile with zero extra upload bandwidth.
            </DialogDescription>
          </DialogHeader>

          <div className="p-3 rounded-xl border border-blue-500/20 bg-blue-500/5 text-[11px] text-muted-foreground flex items-start gap-2">
            <Info className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
            <span>
              Google Business photos load via FRAMIQ&apos;s secure server proxy (
              <code>/api/gmb/photo</code>). Note that Google Places photo references may rotate over time — for permanent hero/OG banners, prefer BYOS storage or a permanent public HTTPS URL.
            </span>
          </div>

          {!gmb.connected ? (
            <div className="py-10 text-center space-y-3 border border-dashed rounded-xl bg-muted/20">
              <MapPin className="w-8 h-8 text-muted-foreground/60 mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  Google Business Profile Not Connected
                </p>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  Connect your Google Maps / Business Place ID in Tenant Settings to browse your verified studio photos here.
                </p>
              </div>
              <Link
                href="/settings/tenant"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold"
              >
                <span>Connect GMB in Tenant Settings</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : gmb.photos.length === 0 ? (
            <div className="py-10 text-center space-y-2 border border-dashed rounded-xl bg-muted/20">
              <Images className="w-8 h-8 text-muted-foreground/60 mx-auto" />
              <p className="text-sm font-semibold text-foreground">
                No Google Business Photos Returned
              </p>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                Verify your Place ID in Tenant Settings or click Sync GMB Photos Now there.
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
