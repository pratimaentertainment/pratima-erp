'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Lock, Unlock, ShieldCheck, Download, Loader2, FolderLock, FolderOpen } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  toggleSelectionAllowDownloadsAction,
  unlockOrRevokeDriveAccessAction,
} from '@/actions/selection.actions';
import { useTranslation } from '@/providers/i18n-context';

export interface DriveFolderAccessControlsProps {
  selectionId: string;
  allowDownloads?: boolean;
  driveOriginalsFolderId?: string | null;
  drivePreviewFolderId?: string | null;
  driveOriginalsShared?: boolean;
  drivePreviewShared?: boolean;
  isStoragePurged?: boolean;
  compact?: boolean;
  onUpdated?: (next: {
    allowDownloads?: boolean;
    driveOriginalsShared?: boolean;
    drivePreviewShared?: boolean;
  }) => void;
}

/**
 * Reusable studio owner controls for isolated Stage 4A Google Drive `originals/`
 * and `preview/` folder permissions (`anyone/reader` unlock/revoke) plus `allowDownloads` toggle.
 */
export function DriveFolderAccessControls({
  selectionId,
  allowDownloads = false,
  driveOriginalsFolderId,
  drivePreviewFolderId,
  driveOriginalsShared = false,
  drivePreviewShared = false,
  isStoragePurged = false,
  compact = false,
  onUpdated,
}: DriveFolderAccessControlsProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [overrideState, setOverrideState] = React.useState<{
    selectionId: string;
    allowDownloads: boolean;
    driveOriginalsShared: boolean;
    drivePreviewShared: boolean;
  } | null>(null);

  const localState =
    overrideState && overrideState.selectionId === selectionId
      ? overrideState
      : {
          selectionId,
          allowDownloads,
          driveOriginalsShared,
          drivePreviewShared,
        };

  if (isStoragePurged) {
    return null;
  }

  const hasDriveSubfolders = Boolean(driveOriginalsFolderId || drivePreviewFolderId);
  if (!hasDriveSubfolders) {
    return null;
  }

  const handleDriveAction = async (
    target: 'preview' | 'originals',
    action: 'unlock' | 'revoke'
  ) => {
    const key = `${target}:${action}`;
    setBusyKey(key);
    try {
      const res = await unlockOrRevokeDriveAccessAction({ selectionId, target, action });
      if (!res.success || !res.data) {
        toast.error(res.error || t('selections.toastDriveFailed'));
        return;
      }
      const next = {
        selectionId,
        allowDownloads: localState.allowDownloads,
        driveOriginalsShared: Boolean(res.data.driveOriginalsShared),
        drivePreviewShared: Boolean(res.data.drivePreviewShared),
      };
      setOverrideState(next);
      onUpdated?.({
        allowDownloads: next.allowDownloads,
        driveOriginalsShared: next.driveOriginalsShared,
        drivePreviewShared: next.drivePreviewShared,
      });
      toast.success(t('selections.toastDriveUpdated'));
      router.refresh();
    } catch (err: any) {
      toast.error(err?.message || t('selections.toastDriveFailed'));
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleDownloads = async () => {
    setBusyKey('downloads');
    try {
      const nextAllowed = !localState.allowDownloads;
      const res = await toggleSelectionAllowDownloadsAction(selectionId, nextAllowed);
      if (!res.success || !res.data) {
        toast.error(res.error || t('selections.toastDriveFailed'));
        return;
      }
      const next = {
        selectionId,
        allowDownloads: Boolean(res.data.allowDownloads),
        driveOriginalsShared: Boolean(res.data.driveOriginalsShared),
        drivePreviewShared: localState.drivePreviewShared,
      };
      setOverrideState(next);
      onUpdated?.({
        allowDownloads: next.allowDownloads,
        driveOriginalsShared: next.driveOriginalsShared,
        drivePreviewShared: next.drivePreviewShared,
      });
      toast.success(t('selections.toastDriveUpdated'));
      router.refresh();
    } catch (err: any) {
      toast.error(err?.message || t('selections.toastDriveFailed'));
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div
      className={
        compact
          ? 'mt-2 pt-2 border-t border-border/60 flex flex-wrap items-center gap-1.5 text-[11px]'
          : 'mt-3 p-3 rounded-lg border border-border/70 bg-muted/30 space-y-2 text-xs'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2 w-full">
        <div className="flex items-center gap-1.5 font-semibold text-foreground">
          <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" />
          <span>{t('selections.driveAccessTitle')}</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {driveOriginalsFolderId && (
            <Badge
              variant="outline"
              className={
                localState.driveOriginalsShared
                  ? 'text-[10px] border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 gap-1'
                  : 'text-[10px] border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 gap-1'
              }
            >
              {localState.driveOriginalsShared ? (
                <>
                  <FolderOpen className="w-3 h-3" />
                  <span>{t('selections.driveSharedBadge')}</span>
                </>
              ) : (
                <>
                  <FolderLock className="w-3 h-3" />
                  <span>{t('selections.drivePrivateBadge')}</span>
                </>
              )}
            </Badge>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busyKey !== null}
            onClick={handleToggleDownloads}
            className="h-7 px-2 text-[11px] gap-1"
          >
            {busyKey === 'downloads' ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Download className="w-3 h-3" />
            )}
            <span>
              {t('selections.allowDownloadsLabel')}:{' '}
              {localState.allowDownloads ? t('selections.downloadsOn') : t('selections.downloadsOff')}
            </span>
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {driveOriginalsFolderId &&
          (localState.driveOriginalsShared ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busyKey !== null}
              onClick={() => handleDriveAction('originals', 'revoke')}
              className="h-7 px-2.5 text-[11px] gap-1 border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-500/10"
            >
              {busyKey === 'originals:revoke' ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Lock className="w-3 h-3" />
              )}
              <span>{t('selections.revokeDriveAccessBtn')}</span>
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busyKey !== null || !localState.allowDownloads}
              onClick={() => handleDriveAction('originals', 'unlock')}
              className="h-7 px-2.5 text-[11px] gap-1 border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10"
            >
              {busyKey === 'originals:unlock' ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Unlock className="w-3 h-3" />
              )}
              <span>{t('selections.unlockOriginalsBtn')}</span>
            </Button>
          ))}

        {drivePreviewFolderId &&
          (localState.drivePreviewShared ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busyKey !== null}
              onClick={() => handleDriveAction('preview', 'revoke')}
              className="h-7 px-2.5 text-[11px] gap-1 text-muted-foreground hover:text-foreground"
            >
              {busyKey === 'preview:revoke' ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Lock className="w-3 h-3" />
              )}
              <span>{t('selections.lockPreviewsBtn')}</span>
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busyKey !== null}
              onClick={() => handleDriveAction('preview', 'unlock')}
              className="h-7 px-2.5 text-[11px] gap-1 text-primary hover:bg-primary/10"
            >
              {busyKey === 'preview:unlock' ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Unlock className="w-3 h-3" />
              )}
              <span>{t('selections.unlockPreviewsBtn')}</span>
            </Button>
          ))}
      </div>
    </div>
  );
}
