'use client';

import * as React from 'react';
import { toast } from 'sonner';
import {
  ScanFace,
  Loader2,
  Trash2,
  Copy,
  Check,
  ShieldAlert,
  CheckCircle2,
  Play,
  Square,
  Save,
  IndianRupee,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  deleteSelectionFaceIndexAction,
  getSelectionFaceSearchStatusAction,
  indexSelectionFacesBatchAction,
  updateSelectionGuestDeliverySettingsAction,
  type SelectionFaceSearchStatusDTO,
} from '@/actions/face-search.actions';
import {
  resolveEffectiveGuestDeliverySettings,
  type GuestDeliveryMode,
} from '@/lib/payments/guest-payment-utils';
import { useTranslation } from '@/providers/i18n-context';

interface FaceSearchControlsProps {
  selectionId: string;
  selectionTitle: string;
  guestPortalKey?: string | null;
  compact?: boolean;
}

export function FaceSearchControls({
  selectionId,
  selectionTitle,
  guestPortalKey,
  compact = false,
}: FaceSearchControlsProps) {
  const { t } = useTranslation();
  const [statusData, setStatusData] = React.useState<SelectionFaceSearchStatusDTO | null>(null);
  const [permissionDenied, setPermissionDenied] = React.useState(false);
  const [isLoaded, setIsLoaded] = React.useState(false);
  const [dialogOpen, setDialogOpen] = React.useState(false);

  const [isIndexing, setIsIndexing] = React.useState(false);
  const [progressText, setProgressText] = React.useState<string>('');
  const [webpSkippedCount, setWebpSkippedCount] = React.useState<number>(0);
  const cancelRef = React.useRef(false);

  const [confirmDeleteOpen, setConfirmDeleteOpen] = React.useState(false);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [copiedLink, setCopiedLink] = React.useState(false);

  const [overrideModeSelect, setOverrideModeSelect] = React.useState<string>('');
  const [overridePriceRupees, setOverridePriceRupees] = React.useState<string>('');
  const [isSavingPricing, setIsSavingPricing] = React.useState(false);

  const syncPricingDrafts = React.useCallback((data: SelectionFaceSearchStatusDTO) => {
    setOverrideModeSelect(data.guestDeliveryModeOverride || '');
    setOverridePriceRupees(
      data.guestPhotoPricePaiseOverride && data.guestPhotoPricePaiseOverride >= 100
        ? String(Math.round(data.guestPhotoPricePaiseOverride / 100))
        : ''
    );
  }, []);

  const loadStatus = React.useCallback(async () => {
    const res = await getSelectionFaceSearchStatusAction(selectionId);
    if (!res.success || !res.data) {
      if (res.error && res.error.toLowerCase().includes('forbidden')) {
        setPermissionDenied(true);
      }
      setIsLoaded(true);
      return;
    }
    setPermissionDenied(false);
    setStatusData(res.data);
    syncPricingDrafts(res.data);
    setIsLoaded(true);
  }, [selectionId, syncPricingDrafts]);

  React.useEffect(() => {
    let active = true;
    getSelectionFaceSearchStatusAction(selectionId).then((res) => {
      if (!active) return;
      if (!res.success || !res.data) {
        if (res.error && res.error.toLowerCase().includes('forbidden')) {
          setPermissionDenied(true);
        }
        setIsLoaded(true);
        return;
      }
      setStatusData(res.data);
      syncPricingDrafts(res.data);
      setIsLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [selectionId, syncPricingDrafts]);

  if (permissionDenied) {
    return null;
  }

  const eventGuestUrl =
    guestPortalKey && typeof window !== 'undefined'
      ? `${window.location.origin}/guest/${encodeURIComponent(guestPortalKey)}`
      : guestPortalKey
      ? `/guest/${encodeURIComponent(guestPortalKey)}`
      : '';

  const handleStartIndexing = async () => {
    if (!statusData?.providerConfigured) {
      toast.error(t('faceSearch.notConfiguredToast'));
      return;
    }

    cancelRef.current = false;
    setIsIndexing(true);
    setWebpSkippedCount(0);

    let cursor = 0;
    let totalPhotos = statusData.totalEligiblePhotos;
    let accumulatedWebpSkipped = 0;

    try {
      while (!cancelRef.current) {
        setProgressText(
          t('faceSearch.indexingProgress', {
            current: Math.min(cursor, totalPhotos),
            total: totalPhotos,
          })
        );

        const batchRes = await indexSelectionFacesBatchAction({
          selectionId,
          cursorOffset: cursor,
          batchSize: 5,
        });

        if (!batchRes.success || !batchRes.data) {
          toast.error(batchRes.error || t('faceSearch.indexingFailedToast'));
          break;
        }

        totalPhotos = batchRes.data.totalEligiblePhotos;
        cursor = batchRes.data.nextCursorOffset;
        accumulatedWebpSkipped += batchRes.data.webpNeedsConversionIds.length;
        setWebpSkippedCount(accumulatedWebpSkipped);

        if (batchRes.data.done || batchRes.data.processedCount === 0) {
          toast.success(t('faceSearch.indexingCompletedToast'));
          break;
        }
      }

      if (cancelRef.current) {
        toast.info(t('faceSearch.indexingCancelledToast'));
      }
      await loadStatus();
    } finally {
      setIsIndexing(false);
      setProgressText('');
    }
  };

  const handleDeleteIndex = async () => {
    setIsDeleting(true);
    try {
      const res = await deleteSelectionFaceIndexAction(selectionId);
      if (!res.success) {
        toast.error(res.error || t('faceSearch.deleteFailedToast'));
        return;
      }
      toast.success(t('faceSearch.deleteSuccessToast'));
      setConfirmDeleteOpen(false);
      await loadStatus();
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCopyEventGuestLink = () => {
    if (!eventGuestUrl) return;
    navigator.clipboard.writeText(eventGuestUrl);
    setCopiedLink(true);
    toast.success(t('faceSearch.guestLinkCopiedToast'));
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleSaveEventPricing = async () => {
    if (!statusData) return;
    const trimmedPrice = overridePriceRupees.trim();
    const parsedPricePaise = trimmedPrice
      ? Math.round(Number(trimmedPrice) * 100)
      : null;

    if (
      trimmedPrice &&
      (!Number.isFinite(parsedPricePaise) ||
        !Number.isInteger(parsedPricePaise) ||
        parsedPricePaise! < 100)
    ) {
      toast.error(t('faceSearch.pricingSaveFailedToast'));
      return;
    }

    setIsSavingPricing(true);
    try {
      const res = await updateSelectionGuestDeliverySettingsAction({
        selectionId,
        guestDeliveryModeOverride: (overrideModeSelect || null) as GuestDeliveryMode | null,
        guestPhotoPricePaiseOverride: parsedPricePaise,
      });

      if (!res.success || !res.data) {
        toast.error(res.error || t('faceSearch.pricingSaveFailedToast'));
        return;
      }

      const updated: SelectionFaceSearchStatusDTO = {
        ...statusData,
        guestDeliveryModeOverride: res.data.guestDeliveryModeOverride,
        guestPhotoPricePaiseOverride: res.data.guestPhotoPricePaiseOverride,
        effectiveDeliveryMode: res.data.effectiveDeliveryMode,
        effectivePhotoPricePaise: res.data.effectivePhotoPricePaise,
      };
      setStatusData(updated);
      syncPricingDrafts(updated);
      toast.success(t('faceSearch.pricingSavedToast'));
    } finally {
      setIsSavingPricing(false);
    }
  };

  const draftEffective = statusData
    ? resolveEffectiveGuestDeliverySettings({
        studioGateway: {
          guestDeliveryMode: statusData.studioDefaultDeliveryMode,
          defaultPhotoPricePaise: statusData.studioDefaultPhotoPricePaise,
        },
        selectionOverride: {
          guestDeliveryModeOverride: overrideModeSelect || null,
          guestPhotoPricePaiseOverride: overridePriceRupees.trim()
            ? Math.round(Number(overridePriceRupees) * 100)
            : null,
        },
      })
    : null;

  const panelBody = (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ScanFace className="w-4 h-4 text-primary" />
          <span className="text-xs font-bold">{t('faceSearch.panelTitle')}</span>
          {statusData && (
            <Badge
              variant={statusData.status === 'READY' ? 'default' : 'outline'}
              className="text-[10px]"
            >
              {statusData.status}
            </Badge>
          )}
        </div>
        {statusData && (
          <span className="text-[11px] text-muted-foreground">
            {statusData.providerConfigured
              ? `${statusData.providerName} (${statusData.region})`
              : t('faceSearch.providerMissingBadge')}
          </span>
        )}
      </div>

      {!isLoaded ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>{t('common.loading')}</span>
        </div>
      ) : statusData ? (
        <>
          {!statusData.providerConfigured && (
            <div className="p-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{t('faceSearch.notConfiguredHint')}</span>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center p-2.5 rounded-lg border bg-muted/25 text-xs">
            <div>
              <div className="text-[10px] text-muted-foreground">{t('faceSearch.indexedPhotosLabel')}</div>
              <div className="font-bold">
                {statusData.indexedPhotoCount} / {statusData.totalEligiblePhotos}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-muted-foreground">{t('faceSearch.indexedFacesLabel')}</div>
              <div className="font-bold">{statusData.indexedFaceCount}</div>
            </div>
            <div>
              <div className="text-[10px] text-muted-foreground">{t('faceSearch.taggedGuestsLabel')}</div>
              <div className="font-bold">{statusData.taggedGuestsCount}</div>
            </div>
            <div>
              <div className="text-[10px] text-muted-foreground">{t('faceSearch.regionLabel')}</div>
              <div className="font-mono text-[11px] font-semibold">{statusData.region}</div>
            </div>
          </div>

          {webpSkippedCount > 0 && (
            <div className="p-2 rounded-lg border border-amber-500/30 bg-amber-500/10 text-[11px] text-amber-800 dark:text-amber-300">
              {t('faceSearch.webpSkippedNotice', { count: webpSkippedCount })}
            </div>
          )}

          {statusData.lastError && (
            <div className="p-2 rounded-lg border border-rose-500/30 bg-rose-500/10 text-[11px] text-rose-700 dark:text-rose-300">
              {statusData.lastError}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {!isIndexing ? (
              <Button
                type="button"
                size="sm"
                disabled={!statusData.providerConfigured || statusData.totalEligiblePhotos === 0}
                onClick={handleStartIndexing}
                className="h-8 text-xs gap-1.5"
              >
                <Play className="w-3 h-3" />
                <span>{t('faceSearch.indexEventBtn')}</span>
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  cancelRef.current = true;
                }}
                className="h-8 text-xs gap-1.5"
              >
                <Square className="w-3 h-3" />
                <span>{progressText || t('common.cancel')}</span>
              </Button>
            )}

            {eventGuestUrl && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyEventGuestLink}
                className="h-8 text-xs gap-1.5"
              >
                {copiedLink ? (
                  <Check className="w-3 h-3 text-emerald-600" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                <span>{t('faceSearch.copyGuestLinkBtn')}</span>
              </Button>
            )}

            {(statusData.indexedPhotoCount > 0 || statusData.status === 'READY') && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isIndexing || isDeleting}
                onClick={() => setConfirmDeleteOpen(true)}
                className="h-8 text-xs gap-1.5 text-destructive"
              >
                <Trash2 className="w-3 h-3" />
                <span>{t('faceSearch.deleteIndexBtn')}</span>
              </Button>
            )}
          </div>

          {/* Per-Event Guest Photo Access & Price Override */}
          <div className="pt-3 border-t border-border/60 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <IndianRupee className="w-3.5 h-3.5 text-primary" />
                <span>{t('faceSearch.guestPricingTitle')}</span>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <Badge
                  variant={
                    statusData.effectiveDeliveryMode === 'FREE_ALL'
                      ? 'default'
                      : 'outline'
                  }
                  className={
                    statusData.effectiveDeliveryMode === 'FREE_ALL'
                      ? 'text-[10px] bg-emerald-600 text-white'
                      : statusData.effectiveDeliveryMode === 'FREE_WATERMARKED'
                      ? 'text-[10px] border-sky-500/40 text-sky-700 dark:text-sky-300'
                      : 'text-[10px] border-amber-500/40 text-amber-800 dark:text-amber-300'
                  }
                >
                  {statusData.effectiveDeliveryMode === 'FREE_ALL'
                    ? t('faceSearch.modeFreeAllBadge')
                    : statusData.effectiveDeliveryMode === 'FREE_WATERMARKED'
                    ? t('faceSearch.modeFreeWatermarkedBadge')
                    : t('faceSearch.modePaidBadge', {
                        price: Math.round(statusData.effectivePhotoPricePaise / 100),
                      })}
                </Badge>
                <span className="text-[10px] text-muted-foreground">
                  {statusData.guestDeliveryModeOverride !== null ||
                  statusData.guestPhotoPricePaiseOverride !== null
                    ? t('faceSearch.customOverrideBadge')
                    : t('faceSearch.studioDefaultBadge')}
                </span>
              </div>
            </div>

            {statusData.canManageGuestPricing && draftEffective && (
              <div className="space-y-2.5 p-2.5 rounded-lg border bg-muted/20">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                  <div
                    className={
                      draftEffective.effectiveDeliveryMode === 'PAID_UNLOCK'
                        ? 'sm:col-span-6 space-y-1'
                        : 'sm:col-span-9 space-y-1'
                    }
                  >
                    <Label htmlFor={`guest-mode-${selectionId}`} className="text-[11px] font-semibold">
                      {t('faceSearch.deliveryModeLabel')}
                    </Label>
                    <select
                      id={`guest-mode-${selectionId}`}
                      value={overrideModeSelect}
                      onChange={(e) => setOverrideModeSelect(e.target.value)}
                      className="flex h-8 w-full rounded-md border border-input bg-background px-2.5 py-1 text-xs shadow-2xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    >
                      <option value="">{t('faceSearch.useStudioDefaultOpt')}</option>
                      <option value="PAID_UNLOCK">{t('faceSearch.optPaidUnlock')}</option>
                      <option value="FREE_WATERMARKED">{t('faceSearch.optFreeWatermarked')}</option>
                      <option value="FREE_ALL">{t('faceSearch.optFreeAll')}</option>
                    </select>
                  </div>

                  {draftEffective.effectiveDeliveryMode === 'PAID_UNLOCK' && (
                    <div className="sm:col-span-4 space-y-1">
                      <Label htmlFor={`guest-price-${selectionId}`} className="text-[11px] font-semibold">
                        {t('faceSearch.customPriceLabel')}
                      </Label>
                      <Input
                        id={`guest-price-${selectionId}`}
                        type="number"
                        min={1}
                        max={100000}
                        step={1}
                        value={overridePriceRupees}
                        onChange={(e) => setOverridePriceRupees(e.target.value)}
                        placeholder={t('faceSearch.customPricePlaceholder', {
                          price: Math.round(statusData.studioDefaultPhotoPricePaise / 100),
                        })}
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                  )}

                  <div className={draftEffective.effectiveDeliveryMode === 'PAID_UNLOCK' ? 'sm:col-span-2' : 'sm:col-span-3'}>
                    <Button
                      type="button"
                      size="sm"
                      disabled={isSavingPricing}
                      onClick={handleSaveEventPricing}
                      className="w-full h-8 text-xs gap-1"
                    >
                      {isSavingPricing ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Save className="w-3 h-3" />
                      )}
                      <span>{t('faceSearch.saveGuestPricingBtn')}</span>
                    </Button>
                  </div>
                </div>

                {draftEffective.effectiveDeliveryMode === 'PAID_UNLOCK' &&
                  draftEffective.effectivePhotoPricePaise < 100 && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300">
                      {t('faceSearch.paidPriceMissingWarn')}
                    </p>
                  )}
              </div>
            )}

            <p className="text-[11px] text-muted-foreground">
              {t('faceSearch.overrideScopeHint')}
            </p>
          </div>
        </>
      ) : null}
    </div>
  );

  return (
    <>
      {compact ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setDialogOpen(true)}
          className="h-8 px-2 text-xs flex items-center gap-1 border-sky-500/30 text-sky-700 dark:text-sky-300 hover:bg-sky-500/10"
          title={t('faceSearch.panelTitle')}
        >
          {statusData?.status === 'READY' ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          ) : (
            <ScanFace className="w-3.5 h-3.5" />
          )}
          <span>{t('faceSearch.compactBtn')}</span>
        </Button>
      ) : (
        <div className="p-3.5 rounded-xl border bg-card/70">{panelBody}</div>
      )}

      {compact && (
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent className="max-w-lg p-6">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base">
                <ScanFace className="w-4 h-4 text-primary" />
                <span>
                  {t('faceSearch.dialogTitle', { title: selectionTitle })}
                </span>
              </DialogTitle>
              <DialogDescription className="text-xs">
                {t('faceSearch.dialogDesc')}
              </DialogDescription>
            </DialogHeader>
            {panelBody}
          </DialogContent>
        </Dialog>
      )}

      <Dialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <DialogContent className="max-w-md p-6">
          <DialogHeader>
            <DialogTitle className="text-base">{t('faceSearch.deleteConfirmTitle')}</DialogTitle>
            <DialogDescription className="text-xs">
              {t('faceSearch.deleteConfirmDesc')}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setConfirmDeleteOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={isDeleting}
              onClick={handleDeleteIndex}
            >
              {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />}
              {t('faceSearch.deleteIndexBtn')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
