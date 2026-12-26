'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { TenantUpdateInput, tenantUpdateSchema } from '@/lib/validations/tenant.schema';
import { updateTenantProfileAction } from '@/actions/tenant.actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from '@/components/ui/form';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Star, Sparkles, Building2, Film, Plus, Trash2, Video, Play, Award, RotateCcw } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { TenantGmbConnector } from '@/components/forms/tenant-gmb-connector';
import { useTranslation } from '@/providers/i18n-context';
import {
  CommitmentTenet,
  DEFAULT_COMMITMENT_TENETS,
  resolveCommitmentTenets,
} from '@/constants/commitment-tenets.constants';

export function TenantForm({ initialData }: { initialData: any }) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);

  const form = useForm<any>({
    resolver: zodResolver(tenantUpdateSchema),
    defaultValues: {
      name: initialData?.name || '',
      companyLegalName: initialData?.companyLegalName || '',
      tradeName: initialData?.tradeName || '',
      logoUrl: initialData?.logoUrl || '',
      gstNumber: initialData?.gstNumber || '',
      panNumber: initialData?.panNumber || '',
      cinNumber: initialData?.cinNumber || '',
      website: initialData?.website || '',
      email: initialData?.email || '',
      phone: initialData?.phone || '',
      country: initialData?.country || 'US',
      state: initialData?.state || '',
      city: initialData?.city || '',
      address: initialData?.address || '',
      postalCode: initialData?.postalCode || '',
      timezone: initialData?.timezone || 'UTC',
      currency: initialData?.currency || 'USD',
      language: initialData?.language || 'en',
      fiscalYearStartMonth: initialData?.fiscalYearStartMonth || 1,
      gmbPlaceId: initialData?.gmbPlaceId || '',
      defaultPromoVideoUrl: initialData?.defaultPromoVideoUrl || '',
      storefrontMedia: initialData?.storefrontMedia || { videos: [], featuredPhotos: [] },
      commitmentTenets: resolveCommitmentTenets({
        tenantTenets: initialData?.commitmentTenets,
        legacyWhyChooseUs: initialData?.whyChooseUs,
      }),
      isActive: initialData?.isActive ?? true,
    },
  });

  async function onSubmit(data: TenantUpdateInput) {
    setLoading(true);
    const result = await updateTenantProfileAction(data);
    setLoading(false);

    if (result.success) {
      toast.success(t('settings.tenant.toastUpdated'));
    } else {
      toast.error(result.error || t('settings.tenant.toastUpdateFailed'));
    }
  }

  const storefrontMedia = form.watch('storefrontMedia') || { videos: [], featuredPhotos: [] };
  const videos: Array<{ id: string; title: string; url: string; category: string }> = storefrontMedia.videos || [];
  const commitmentTenets: CommitmentTenet[] = form.watch('commitmentTenets') || [];

  const handleAddTenet = () => {
    if (commitmentTenets.length >= 10) {
      toast.error(t('settings.tenant.toastMaxTenets'));
      return;
    }
    form.setValue(
      'commitmentTenets',
      [...commitmentTenets, { title: '', description: '' }],
      { shouldDirty: true }
    );
  };

  const handleRemoveTenet = (index: number) => {
    form.setValue(
      'commitmentTenets',
      commitmentTenets.filter((_, idx) => idx !== index),
      { shouldDirty: true }
    );
  };

  const handleUpdateTenet = (index: number, field: keyof CommitmentTenet, value: string) => {
    const next = [...commitmentTenets];
    next[index] = { ...next[index], [field]: value };
    form.setValue('commitmentTenets', next, { shouldDirty: true });
  };

  const handleResetTenets = () => {
    form.setValue(
      'commitmentTenets',
      DEFAULT_COMMITMENT_TENETS.map((t) => ({ ...t })),
      { shouldDirty: true }
    );
    toast.success(t('settings.tenant.toastResetTenets'));
  };

  const handleAddVideo = () => {
    if (videos.length >= 6) {
      toast.error(t('settings.tenant.toastMaxVideos'));
      return;
    }
    const newVideos = [
      ...videos,
      {
        id: `vid-${Date.now()}`,
        title: 'Wedding Highlights',
        url: '',
        category: 'Weddings',
      },
    ];
    form.setValue(
      'storefrontMedia',
      {
        ...storefrontMedia,
        videos: newVideos,
      },
      { shouldDirty: true }
    );
  };

  const handleRemoveVideo = (index: number) => {
    const newVideos = videos.filter((_, idx) => idx !== index);
    form.setValue(
      'storefrontMedia',
      {
        ...storefrontMedia,
        videos: newVideos,
      },
      { shouldDirty: true }
    );
  };

  const handleUpdateVideo = (index: number, field: string, value: string) => {
    const newVideos = [...videos];
    newVideos[index] = { ...newVideos[index], [field]: value };
    form.setValue(
      'storefrontMedia',
      {
        ...storefrontMedia,
        videos: newVideos,
      },
      { shouldDirty: true }
    );
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        {/* 1. Main Company Details Card */}
        <Card>
          <CardHeader>
            <CardTitle className="text-xl font-bold flex items-center gap-2">
              <Building2 className="w-5 h-5 text-primary" />
              <span>{t('settings.tenant.companyDetailsTitle')}</span>
            </CardTitle>
            <CardDescription>{t('settings.tenant.companyDetailsDesc')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('settings.tenant.brandNameStar')}</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="companyLegalName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('settings.tenant.legalCompanyName')}</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value || ''} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('settings.tenant.contactEmail')}</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value || ''} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('settings.tenant.phoneNumber')}</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value || ''} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="website"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('settings.tenant.website')}</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value || ''} placeholder="https://yourstudio.com" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="gstNumber"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('settings.tenant.gstTaxId')}</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value || ''} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="country"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('settings.tenant.country')}</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="currency"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('settings.tenant.currencyCode')}</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="city"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('settings.tenant.city')}</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value || ''} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="timezone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('settings.tenant.timezone')}</FormLabel>
                    <FormControl>
                      <Input {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </CardContent>
        </Card>

        {/* 2. Google My Business (GMB) Integration Card */}
        <Card className="border-border/80 shadow-xs relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-500 via-emerald-500 to-blue-500" />
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Star className="w-4 h-4 fill-amber-500" />
                </div>
                <div>
                  <CardTitle className="text-lg font-bold flex items-center gap-2">
                    <span>{t('settings.tenant.gmbTitle')}</span>
                    <Badge variant="secondary" className="text-[10px] font-semibold uppercase tracking-wider">
                      {t('settings.tenant.localSeoBadge')}
                    </Badge>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    {t('settings.tenant.gmbDesc')}
                  </CardDescription>
                </div>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <FormField
              control={form.control}
              name="gmbPlaceId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-semibold">{t('settings.tenant.gmbLocationLabel')}</FormLabel>
                  <FormControl>
                    <TenantGmbConnector
                      value={field.value}
                      onChange={(placeId) => {
                        field.onChange(placeId);
                      }}
                      studioName={form.watch('name') || initialData?.name || 'Studio'}
                    />
                  </FormControl>
                  <FormDescription className="text-[11px] leading-relaxed">
                    {t('settings.tenant.gmbLocationDesc')}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="p-3.5 rounded-xl bg-muted/40 border border-border/60 text-xs space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-foreground">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span>{t('settings.tenant.zeroStorageTitle')}</span>
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                {t('settings.tenant.zeroStorageDesc')}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* 3. Storefront Videos & Featured Media Card */}
        <Card className="border-border/80 shadow-xs relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-purple-500 via-pink-500 to-rose-500" />
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
                  <Film className="w-4 h-4" />
                </div>
                <div>
                  <CardTitle className="text-lg font-bold flex items-center gap-2">
                    <span>{t('settings.tenant.videosTitle')}</span>
                    <Badge variant="secondary" className="text-[10px] font-semibold uppercase tracking-wider">
                      {t('settings.tenant.reelsYoutubeBadge')}
                    </Badge>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    {t('settings.tenant.videosDesc')}
                  </CardDescription>
                </div>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-6">
            {/* Primary Promo Video URL */}
            <FormField
              control={form.control}
              name="defaultPromoVideoUrl"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-xs font-semibold">{t('settings.tenant.primaryFilmLabel')}</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      value={field.value || ''}
                      placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
                      className="text-xs h-9"
                    />
                  </FormControl>
                  <FormDescription className="text-[11px] leading-relaxed">
                    {t('settings.tenant.primaryFilmDesc')}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Featured Videos List */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <Video className="w-3.5 h-3.5 text-purple-500" />
                    <span>{t('settings.tenant.featuredShowcaseTitle', { count: videos.length })}</span>
                  </h4>
                  <p className="text-[11px] text-muted-foreground">
                    {t('settings.tenant.featuredShowcaseDesc')}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddVideo}
                  disabled={videos.length >= 6}
                  className="h-8 text-xs gap-1 border-purple-500/30 text-purple-700 dark:text-purple-300 hover:bg-purple-500/10"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('settings.tenant.addVideoBtn')}</span>
                </Button>
              </div>

              {videos.length === 0 ? (
                <div className="p-6 rounded-xl border border-dashed border-border/80 text-center space-y-2 bg-muted/20">
                  <Play className="w-8 h-8 text-muted-foreground/60 mx-auto" />
                  <p className="text-xs font-medium text-foreground">{t('settings.tenant.noVideosTitle')}</p>
                  <p className="text-[11px] text-muted-foreground max-w-sm mx-auto">
                    {t('settings.tenant.noVideosDesc')}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {videos.map((vid, index) => (
                    <div
                      key={vid.id || `v-${index}`}
                      className="p-3.5 rounded-xl border border-border/70 bg-card/60 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                          <Film className="w-3.5 h-3.5 text-muted-foreground" />
                          <span>{t('settings.tenant.videoItemTitle', { num: index + 1 })}</span>
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRemoveVideo(index)}
                          className="h-7 px-2 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-500/10"
                          title={t('settings.tenant.removeVideoTitle')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                        <div className="sm:col-span-4 space-y-1">
                          <label className="text-[11px] font-medium text-muted-foreground">{t('settings.tenant.videoTitleLabel')}</label>
                          <Input
                            value={vid.title}
                            onChange={(e) => handleUpdateVideo(index, 'title', e.target.value)}
                            placeholder={t('settings.tenant.videoTitlePlaceholder')}
                            className="text-xs h-8"
                          />
                        </div>

                        <div className="sm:col-span-3 space-y-1">
                          <label className="text-[11px] font-medium text-muted-foreground">{t('bookings.categoryLabel')}</label>
                          <Select
                            value={vid.category || 'Weddings'}
                            onValueChange={(val) => handleUpdateVideo(index, 'category', val || 'Weddings')}
                          >
                            <SelectTrigger className="text-xs h-8">
                              <SelectValue placeholder={t('bookings.categoryLabel')} />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Weddings">{t('settings.tenant.videoCatWeddings')}</SelectItem>
                              <SelectItem value="Pre-Wedding">{t('settings.tenant.videoCatPreWedding')}</SelectItem>
                              <SelectItem value="Teasers">{t('settings.tenant.videoCatTeasers')}</SelectItem>
                              <SelectItem value="Reels">{t('settings.tenant.videoCatReels')}</SelectItem>
                              <SelectItem value="Other">{t('settings.tenant.videoCatOther')}</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="sm:col-span-5 space-y-1">
                          <label className="text-[11px] font-medium text-muted-foreground">
                            {t('settings.tenant.videoUrlLabel')}
                          </label>
                          <Input
                            value={vid.url}
                            onChange={(e) => handleUpdateVideo(index, 'url', e.target.value)}
                            placeholder="https://youtu.be/... or https://www.instagram.com/reel/..."
                            className="text-xs h-8"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="p-3.5 rounded-xl bg-purple-500/5 border border-purple-500/20 text-xs space-y-1 text-purple-950 dark:text-purple-200">
                <p className="font-semibold text-xs text-purple-900 dark:text-purple-100 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-purple-500" />
                  <span>{t('settings.tenant.supportsYoutubeTitle')}</span>
                </p>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  {t('settings.tenant.supportsYoutubeDesc')}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-xl font-bold flex items-center gap-2">
                  <Award className="w-5 h-5 text-amber-500" />
                  <span>{t('settings.tenant.tenetsTitle')}</span>
                </CardTitle>
                <CardDescription>
                  {t('settings.tenant.tenetsDesc')}
                </CardDescription>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetTenets}
                  className="h-8 text-xs gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t('settings.tenant.resetDefaultsBtn')}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddTenet}
                  disabled={commitmentTenets.length >= 10}
                  className="h-8 text-xs gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t('settings.tenant.addTenetBtn')}</span>
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {commitmentTenets.length === 0 ? (
              <div className="p-6 rounded-xl border border-dashed border-border/80 text-center space-y-2 bg-muted/20">
                <Award className="w-7 h-7 text-muted-foreground/60 mx-auto" />
                <p className="text-xs font-medium text-foreground">{t('settings.tenant.noTenetsTitle')}</p>
                <p className="text-[11px] text-muted-foreground">
                  {t('settings.tenant.noTenetsDesc')}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {commitmentTenets.map((tenet, index) => (
                  <div
                    key={`tenet-${index}`}
                    className="p-3 rounded-xl border border-border/70 bg-card/60 grid grid-cols-1 sm:grid-cols-12 gap-3 items-start"
                  >
                    <div className="sm:col-span-4 space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">
                        {t('settings.tenant.tenetTitleLabel', { num: index + 1 })}
                      </label>
                      <Input
                        value={tenet.title}
                        onChange={(e) => handleUpdateTenet(index, 'title', e.target.value)}
                        placeholder={t('settings.tenant.tenetTitlePlaceholder')}
                        className="text-xs h-8"
                      />
                    </div>
                    <div className="sm:col-span-7 space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">
                        {t('settings.tenant.tenetDescLabel')}
                      </label>
                      <Input
                        value={tenet.description}
                        onChange={(e) => handleUpdateTenet(index, 'description', e.target.value)}
                        placeholder={t('settings.tenant.tenetDescPlaceholder')}
                        className="text-xs h-8"
                      />
                    </div>
                    <div className="sm:col-span-1 flex sm:justify-end sm:pt-5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRemoveTenet(index)}
                        className="h-8 px-2 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-500/10"
                        title={t('settings.tenant.removeTenetTitle')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="flex items-center justify-end gap-3 pt-2">
          <Button type="submit" disabled={loading} className="px-6 font-semibold">
            {loading ? t('settings.tenant.savingChangesBtn') : t('settings.tenant.saveConfigBtn')}
          </Button>
        </div>
      </form>
    </Form>
  );
}
