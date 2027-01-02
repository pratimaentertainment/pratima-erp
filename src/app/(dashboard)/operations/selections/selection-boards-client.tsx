'use client';

import React, { useState, useTransition, useMemo } from 'react';
import Link from 'next/link';
import {
  Camera,
  ChevronLeft,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Download,
  Copy,
  ExternalLink,
  Plus,
  Search,
  Lock,
  Star,
  RefreshCw,
  FileSpreadsheet,
  FileCode,
  Calendar,
  Check,
  User,
  SlidersHorizontal,
  UploadCloud,
  FolderUp,
  Folder,
  MessageSquare,
  Trash2,
  ShieldCheck,
  Eye,
  Unlock,
  Archive,
  ArchiveRestore,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  exportSelectionDataAction,
  grantSelectionExtensionAction,
  updateSelectionDeadlineAction,
  createSelectionBoardAction,
  updateSelectionBoardSettingsAction,
  archiveSelectionBoardAction,
  getSelectionBoardFormOptionsAction,
  listAllSelectionBoardsAction,
  purgeSelectionStorageAction,
  unlockClientSelectionAction,
} from '@/actions/selection.actions';
import { DEFAULT_DEADLINE_POLICY_NOTE } from '@/lib/storage/selection-safety-utils';
import { forcePublicizeGalleryAction } from '@/actions/byos-sync.actions';
import { UniversalUploaderModal } from '@/components/media/universal-uploader-modal';
import { DriveFolderAccessControls } from '@/components/gallery/drive-folder-access-controls';
import { ByosFolderUploader } from '@/components/gallery/byos-folder-uploader';
import { FaceSearchControls } from '@/components/gallery/face-search-controls';
import { toast } from 'sonner';
import { useTranslation } from '@/providers/i18n-context';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export interface SelectionBoardItem {
  id: string;
  title: string;
  status: 'DRAFT' | 'SHARED' | 'IN_PROGRESS' | 'SUBMITTED' | 'EXPIRED' | 'EXTENSION_REQUESTED' | 'COMPLETED';
  rawStatus: string;
  pinCode?: string | null;
  expiresAt?: string | Date | null;
  selectionDeadline?: string | Date | null;
  deadlinePolicyNote?: string | null;
  archivedAt?: string | Date | null;
  isLocked?: boolean;
  isSelectionLocked?: boolean;
  extensionRequested?: boolean;
  extensionReason?: string | null;
  operatorNotes?: string | null;
  isStoragePurged?: boolean;
  purgedAt?: string | Date | null;
  galleryMode?: string;
  allowDownloads?: boolean;
  applyWatermark?: boolean;
  driveOriginalsFolderId?: string | null;
  drivePreviewFolderId?: string | null;
  driveOriginalsShared?: boolean;
  drivePreviewShared?: boolean;
  minSelections?: number | null;
  maxSelections?: number | null;
  instructions?: string | null;
  customer: {
    id: string;
    firstName: string;
    lastName: string;
    customerCode: string;
    phone?: string | null;
    email?: string | null;
  };
  eventBooking?: {
    id: string;
    bookingNumber: string;
    title: string;
    startDate: string | Date;
  } | null;
  stats: {
    totalItems: number;
    selectedCount: number;
    rejectedCount: number;
    favoriteCount: number;
  };
  createdAt: string | Date;
  updatedAt: string | Date;
}

interface SelectionBoardsClientProps {
  initialBoards: SelectionBoardItem[];
  tenantSlug?: string;
}

export interface SelectionExportItem {
  fileName: string;
  baseName: string;
  isFavorite: boolean;
  clientNote?: string;
  url?: string;
  storageRecordId?: string;
  [key: string]: unknown;
}

export interface SelectionExportData {
  board?: {
    id: string;
    title: string;
    customerName?: string;
  };
  items: SelectionExportItem[];
  filenamesCsv?: string;
  totalSelected: number;
  lightroomQuery?: string;
  lightroomQueryWithoutExt?: string;
  csvContent?: string;
  jsonContent?: string;
  [key: string]: unknown;
}

function formatPresetDeadlineInput(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T23:59`;
}

export function SelectionBoardsClient({ initialBoards, tenantSlug }: SelectionBoardsClientProps) {
  const { t, locale } = useTranslation();
  const [boards, setBoards] = useState<SelectionBoardItem[]>(initialBoards);
  const [isPending, startTransition] = useTransition();

  // Search & Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Export Modal state
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportData, setExportData] = useState<SelectionExportData | null>(null);
  const [exportingBoard, setExportingBoard] = useState<SelectionBoardItem | null>(null);

  // Extend Expiry & Set Deadline Dialog
  const [extendingBoard, setExtendingBoard] = useState<SelectionBoardItem | null>(null);
  const [deadlineInput, setDeadlineInput] = useState<string>('');
  const [isLockedManual, setIsLockedManual] = useState<boolean>(false);

  // Create Board Dialog (also supports Edit Settings mode)
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editingSettingsBoard, setEditingSettingsBoard] = useState<SelectionBoardItem | null>(null);
  const [formOptionsLoading, setFormOptionsLoading] = useState(false);
  const [customerOptions, setCustomerOptions] = useState<
    Array<{ id: string; firstName: string; lastName: string; customerCode: string }>
  >([]);
  const [bookingOptions, setBookingOptions] = useState<
    Array<{ id: string; customerId: string; bookingNumber: string; title: string }>
  >([]);
  const [newTitle, setNewTitle] = useState('');
  const [newCustomerId, setNewCustomerId] = useState('');
  const [newBookingId, setNewBookingId] = useState('');
  const [newPin, setNewPin] = useState('');
  const [regeneratePinFlag, setRegeneratePinFlag] = useState(false);
  const [newExpiryDate, setNewExpiryDate] = useState('');
  const [newDeadlinePolicyNote, setNewDeadlinePolicyNote] = useState('');
  const [newMinSelections, setNewMinSelections] = useState('');
  const [newMaxSelections, setNewMaxSelections] = useState('');
  const [newGalleryMode, setNewGalleryMode] = useState<'SELECTION' | 'DELIVERY'>('SELECTION');
  const [newApplyWatermark, setNewApplyWatermark] = useState(true);
  const [newAllowDownloads, setNewAllowDownloads] = useState(false);
  const [newInstructions, setNewInstructions] = useState('');

  // Archive Board Toggle & Confirmation
  const [showArchived, setShowArchived] = useState(false);
  const [archivingBoard, setArchivingBoard] = useState<SelectionBoardItem | null>(null);

  // Review Extension Request Dialog
  const [reviewingExtensionBoard, setReviewingExtensionBoard] = useState<SelectionBoardItem | null>(null);
  const [extensionDaysPreset, setExtensionDaysPreset] = useState<number>(7);

  // One-Click Storage Purge Dialog
  const [purgingBoard, setPurgingBoard] = useState<SelectionBoardItem | null>(null);
  const [purgeConfirmationText, setPurgeConfirmationText] = useState('');

  // Operator Review & Selection Unlock Dialog
  const [reviewingBoard, setReviewingBoard] = useState<SelectionBoardItem | null>(null);
  const [reviewPhotos, setReviewPhotos] = useState<any[]>([]);
  const [isLoadingReviewPhotos, setIsLoadingReviewPhotos] = useState(false);
  const [operatorNotesInput, setOperatorNotesInput] = useState('');
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [reviewFolderTab, setReviewFolderTab] = useState<string>('ALL');

  const reviewFolderTabs = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of reviewPhotos) {
      const f = p.folderPath || 'General';
      map[f] = (map[f] || 0) + 1;
    }
    return Object.entries(map).map(([folderName, count]) => ({ folderName, count }));
  }, [reviewPhotos]);

  const filteredReviewPhotos = useMemo(() => {
    if (reviewFolderTab === 'ALL') return reviewPhotos;
    return reviewPhotos.filter((p) => (p.folderPath || 'General') === reviewFolderTab);
  }, [reviewPhotos, reviewFolderTab]);

  const handleOpenReview = (board: SelectionBoardItem) => {
    setReviewingBoard(board);
    setOperatorNotesInput(board.operatorNotes || '');
    setReviewFolderTab('ALL');
    setIsLoadingReviewPhotos(true);
    setReviewPhotos([]);

    startTransition(async () => {
      try {
        const res = await exportSelectionDataAction(board.id);
        if (res.success && res.data) {
          setReviewPhotos(res.data.items || []);
        } else {
          toast.error(res.error || t('selections.toastLoadPhotosFailed'));
        }
      } catch (err: unknown) {
        console.error('Failed to load review items:', err);
        toast.error((err as Error).message || t('selections.toastLoadPhotosFailed'));
      } finally {
        setIsLoadingReviewPhotos(false);
      }
    });
  };

  const handleUnlockSelection = async () => {
    if (!reviewingBoard) return;
    if (!operatorNotesInput.trim()) {
      toast.error(t('selections.toastNeedUnlockNotes'));
      return;
    }

    setIsUnlocking(true);
    try {
      const res = await unlockClientSelectionAction(reviewingBoard.id, operatorNotesInput.trim());
      if (res.success) {
        toast.success(t('selections.toastUnlockedSuccess'));
        setBoards((prev) =>
          prev.map((b) =>
            b.id === reviewingBoard.id
              ? {
                  ...b,
                  status: 'IN_PROGRESS',
                  rawStatus: 'IN_PROGRESS',
                  isSelectionLocked: false,
                  isLocked: false,
                  operatorNotes: operatorNotesInput.trim(),
                }
              : b
          )
        );
        setReviewingBoard(null);
        setOperatorNotesInput('');
      } else {
        toast.error(res.error || t('selections.toastUnlockFailed'));
      }
    } catch (err: unknown) {
      console.error('Unlock selection error:', err);
      toast.error((err as Error).message || t('selections.toastUnlockFailed'));
    } finally {
      setIsUnlocking(false);
    }
  };

  // Derived counts
  const extensionRequests = useMemo(
    () => boards.filter((b) => b.extensionRequested || b.status === 'EXTENSION_REQUESTED'),
    [boards]
  );
  const submittedBoards = useMemo(
    () => boards.filter((b) => b.status === 'SUBMITTED'),
    [boards]
  );

  const formatInputDateTime = (val?: string | Date | null) => {
    if (!val) return '';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const applyPresetDaysToFormDeadline = (days: number) => {
    setNewExpiryDate(formatPresetDeadlineInput(days));
  };

  const handleOpenCreateModal = () => {
    setEditingSettingsBoard(null);
    setNewTitle('');
    setNewCustomerId('');
    setNewBookingId('');
    setNewPin('');
    setRegeneratePinFlag(false);
    setNewExpiryDate('');
    setNewDeadlinePolicyNote('');
    setNewMinSelections('');
    setNewMaxSelections('');
    setNewGalleryMode('SELECTION');
    setNewApplyWatermark(true);
    setNewAllowDownloads(false);
    setNewInstructions('');
    setCreateModalOpen(true);

    if (customerOptions.length === 0) {
      setFormOptionsLoading(true);
      startTransition(async () => {
        const res = await getSelectionBoardFormOptionsAction();
        setFormOptionsLoading(false);
        if (res.success && res.data) {
          const data = res.data as { customers?: any[]; bookings?: any[] };
          setCustomerOptions(data.customers || []);
          setBookingOptions(data.bookings || []);
        }
      });
    }
  };

  const handleOpenEditSettingsModal = (board: SelectionBoardItem) => {
    setEditingSettingsBoard(board);
    setNewTitle(board.title);
    setNewCustomerId(board.customer.id);
    setNewBookingId(board.eventBooking?.id || '');
    setNewPin(board.pinCode || '');
    setRegeneratePinFlag(false);
    setNewExpiryDate(formatInputDateTime(board.selectionDeadline || board.expiresAt));
    setNewDeadlinePolicyNote(board.deadlinePolicyNote || '');
    setNewMinSelections(board.minSelections ? String(board.minSelections) : '');
    setNewMaxSelections(board.maxSelections ? String(board.maxSelections) : '');
    setNewGalleryMode(board.galleryMode === 'DELIVERY' ? 'DELIVERY' : 'SELECTION');
    setNewApplyWatermark(board.applyWatermark ?? true);
    setNewAllowDownloads(Boolean(board.allowDownloads));
    setNewInstructions(board.instructions || '');
    setCreateModalOpen(true);
  };

  const handleSaveBoardForm = () => {
    if (!newTitle.trim() || (!editingSettingsBoard && !newCustomerId)) {
      toast.error(t('selections.toastNeedCustomerTitle'));
      return;
    }

    const parsedMin = newMinSelections.trim() ? parseInt(newMinSelections, 10) : null;
    const parsedMax = newMaxSelections.trim() ? parseInt(newMaxSelections, 10) : null;
    const parsedDeadline = newExpiryDate ? new Date(newExpiryDate).toISOString() : null;

    startTransition(async () => {
      if (editingSettingsBoard) {
        const res = await updateSelectionBoardSettingsAction({
          selectionId: editingSettingsBoard.id,
          title: newTitle.trim(),
          pinCode: newPin.trim() || null,
          regeneratePin: regeneratePinFlag,
          selectionDeadline: parsedDeadline,
          deadlinePolicyNote: newDeadlinePolicyNote.trim() || null,
          instructions: newInstructions.trim() || null,
          minSelections: parsedMin && parsedMin > 0 ? parsedMin : null,
          maxSelections: parsedMax && parsedMax > 0 ? parsedMax : null,
          galleryMode: newGalleryMode,
          applyWatermark: newApplyWatermark,
          allowDownloads: newAllowDownloads,
        });
        if (!res.success || !res.data) {
          toast.error(res.error || 'Failed to save board settings.');
          return;
        }
        const refreshed = await listAllSelectionBoardsAction({ includeArchived: showArchived });
        if (refreshed.success && Array.isArray(refreshed.data)) {
          setBoards(refreshed.data as SelectionBoardItem[]);
        }
        toast.success(t('selections.toastBoardUpdated'));
        setCreateModalOpen(false);
        setEditingSettingsBoard(null);
      } else {
        const res = await createSelectionBoardAction({
          customerId: newCustomerId,
          eventBookingId: newBookingId || null,
          title: newTitle.trim(),
          pinCode: newPin.trim() || null,
          selectionDeadline: parsedDeadline,
          deadlinePolicyNote: newDeadlinePolicyNote.trim() || null,
          instructions: newInstructions.trim() || null,
          minSelections: parsedMin && parsedMin > 0 ? parsedMin : null,
          maxSelections: parsedMax && parsedMax > 0 ? parsedMax : null,
          galleryMode: newGalleryMode,
          applyWatermark: newApplyWatermark,
          allowDownloads: newAllowDownloads,
        });
        if (!res.success || !res.data) {
          toast.error(res.error || 'Failed to create board.');
          return;
        }
        const refreshed = await listAllSelectionBoardsAction({ includeArchived: showArchived });
        if (refreshed.success && Array.isArray(refreshed.data)) {
          setBoards(refreshed.data as SelectionBoardItem[]);
        }
        toast.success(t('selections.toastBoardCreated'));
        setCreateModalOpen(false);
      }
    });
  };

  const handleToggleShowArchived = () => {
    const nextShow = !showArchived;
    setShowArchived(nextShow);
    startTransition(async () => {
      const res = await listAllSelectionBoardsAction({ includeArchived: nextShow });
      if (res.success && Array.isArray(res.data)) {
        setBoards(res.data as SelectionBoardItem[]);
      }
    });
  };

  const handleConfirmArchiveToggle = (board: SelectionBoardItem, archive: boolean) => {
    startTransition(async () => {
      const res = await archiveSelectionBoardAction(board.id, archive);
      if (!res.success) {
        toast.error(res.error || 'Failed to update archive state.');
        return;
      }
      const refreshed = await listAllSelectionBoardsAction({ includeArchived: showArchived });
      if (refreshed.success && Array.isArray(refreshed.data)) {
        setBoards(refreshed.data as SelectionBoardItem[]);
      }
      toast.success(archive ? t('selections.toastBoardArchived') : t('selections.toastBoardRestored'));
      setArchivingBoard(null);
    });
  };

  // Filtered Boards
  const filteredBoards = useMemo(() => {
    return boards.filter((b) => {
      if (!showArchived && b.archivedAt) return false;
      if (showArchived && !b.archivedAt && statusFilter === 'ARCHIVED') return false;
      if (statusFilter === 'ARCHIVED') return Boolean(b.archivedAt);

      const matchesSearch =
        b.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        b.customer.firstName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        b.customer.lastName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        b.customer.customerCode.toLowerCase().includes(searchQuery.toLowerCase());

      if (!matchesSearch) return false;

      if (statusFilter === 'ALL') return true;
      if (statusFilter === 'EXTENSION_REQUESTED') return Boolean(b.extensionRequested || b.status === 'EXTENSION_REQUESTED');
      if (statusFilter === 'SUBMITTED') return b.status === 'SUBMITTED';
      if (statusFilter === 'IN_PROGRESS') return b.status === 'IN_PROGRESS' || b.status === 'SHARED';
      if (statusFilter === 'EXPIRED') return b.status === 'EXPIRED';
      return true;
    });
  }, [boards, searchQuery, statusFilter, showArchived]);

  // Open Export Modal
  const handleOpenExport = (board: SelectionBoardItem) => {
    setExportingBoard(board);
    setExportData(null);
    setExportModalOpen(true);

    startTransition(async () => {
      const result = await exportSelectionDataAction(board.id);
      if (!result.success || !result.data) {
        toast.error(result.error || t('selections.toastExportFailed'));
        return;
      }
      setExportData(result.data);
    });
  };

  // Copy Lightroom query to clipboard
  const handleCopyLightroom = (query: string) => {
    navigator.clipboard.writeText(query);
    toast.success(t('selections.toastCopiedLightroom'));
  };

  // Download CSV
  const handleDownloadCSV = () => {
    if (!exportData || !exportingBoard) return;
    const csvStr = exportData.csvContent || exportData.filenamesCsv || '';
    const blob = new Blob([csvStr], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${exportingBoard.title.replace(/\s+/g, '_')}_selections.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success(t('selections.toastDownloadedCsv'));
  };

  // Download JSON
  const handleDownloadJSON = () => {
    if (!exportData || !exportingBoard) return;
    const jsonStr = exportData.jsonContent || JSON.stringify(exportData.items || [], null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${exportingBoard.title.replace(/\s+/g, '_')}_metadata.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success(t('selections.toastDownloadedJson'));
  };

  // Open Set/Extend Deadline Modal
  const handleOpenDeadlineModal = (board: SelectionBoardItem) => {
    setExtendingBoard(board);
    setIsLockedManual(Boolean(board.isSelectionLocked ?? board.isLocked));
    const currentDeadline = board.selectionDeadline || board.expiresAt;
    if (currentDeadline) {
      const d = new Date(currentDeadline);
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const hours = String(d.getHours()).padStart(2, '0');
      const minutes = String(d.getMinutes()).padStart(2, '0');
      setDeadlineInput(`${year}-${month}-${day}T${hours}:${minutes}`);
    } else {
      const d = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      setDeadlineInput(`${year}-${month}-${day}T23:59`);
    }
  };

  // Apply Quick Preset Days
  const handleApplyQuickDays = (days: number) => {
    const d = new Date();
    d.setTime(d.getTime() + days * 24 * 60 * 60 * 1000);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    setDeadlineInput(`${year}-${month}-${day}T23:59`);
  };

  // Save Deadline & Lock
  const handleSaveDeadline = () => {
    if (!extendingBoard) return;

    startTransition(async () => {
      const targetDate = deadlineInput ? new Date(deadlineInput) : null;
      const result = await updateSelectionDeadlineAction(
        extendingBoard.id,
        targetDate,
        isLockedManual
      );

      if (!result.success || !result.data) {
        toast.error(result.error || t('selections.toastDeadlineFailed'));
        return;
      }

      const deadlineData = result.data as {
        selectionDeadline?: string | Date | null;
        isSelectionLocked?: boolean;
        status?: string;
      };
      const updatedDeadline = deadlineData.selectionDeadline ?? targetDate;
      setBoards((prev) =>
        prev.map((b) =>
          b.id === extendingBoard.id
            ? {
                ...b,
                selectionDeadline: updatedDeadline,
                expiresAt: updatedDeadline,
                isSelectionLocked: deadlineData.isSelectionLocked ?? isLockedManual,
                isLocked: deadlineData.isSelectionLocked ?? isLockedManual,
                extensionRequested: false,
                extensionReason: null,
                status: (deadlineData.status as SelectionBoardItem['status']) || b.status,
                rawStatus: deadlineData.status || b.rawStatus,
              }
            : b
        )
      );

      toast.success(
        targetDate
          ? t('selections.toastDeadlineUpdatedDate', { date: targetDate.toLocaleDateString() })
          : t('selections.toastDeadlineUpdated')
      );
      setExtendingBoard(null);
      setReviewingExtensionBoard(null);
    });
  };

  // Quick Approve Extension (+N days)
  const handleApproveExtension = (boardId: string, days: number = 7) => {
    startTransition(async () => {
      const result = await grantSelectionExtensionAction(boardId, days);
      if (!result.success || !result.data) {
        toast.error(result.error || t('selections.toastExtendFailed'));
        return;
      }

      const extData = result.data as {
        selectionDeadline?: string | Date | null;
        expiresAt?: string | Date | null;
        status?: string;
      };
      const updatedDeadline = extData.selectionDeadline || extData.expiresAt;
      setBoards((prev) =>
        prev.map((b) =>
          b.id === boardId
            ? {
                ...b,
                status: (extData.status as SelectionBoardItem['status']) || b.status,
                rawStatus: extData.status || b.rawStatus,
                selectionDeadline: updatedDeadline,
                expiresAt: updatedDeadline,
                isSelectionLocked: false,
                isLocked: false,
                extensionRequested: false,
                extensionReason: null,
              }
            : b
        )
      );

      toast.success(t('selections.toastExtendedDays', { days }));
      setExtendingBoard(null);
      setReviewingExtensionBoard(null);
    });
  };

  // One-Click Storage Purge Action
  const handleConfirmPurgeStorage = () => {
    if (!purgingBoard) return;

    startTransition(async () => {
      const result = await purgeSelectionStorageAction(purgingBoard.id);
      if (!result.success || !result.data) {
        toast.error(result.error || t('customers.toastPurgeFailed'));
        return;
      }

      const purgeData = result.data as {
        purgedAt?: string | Date | null;
        deletedFilesCount?: number;
      };
      setBoards((prev) =>
        prev.map((b) =>
          b.id === purgingBoard.id
            ? {
                ...b,
                isStoragePurged: true,
                purgedAt: purgeData.purgedAt || new Date(),
              }
            : b
        )
      );

      const deletedCount = purgeData.deletedFilesCount ?? 0;
      toast.success(t('customers.toastPurgedCloud', { count: deletedCount }));
      setPurgingBoard(null);
      setPurgeConfirmationText('');
    });
  };

  // Force Publicize Google Drive Permissions
  const handleForcePublicize = (boardId: string) => {
    startTransition(async () => {
      const res = await forcePublicizeGalleryAction(boardId);
      if (res.success && res.data) {
        toast.success(
          t('selections.toastPublicizeSuccess', {
            message: res.data.message,
            count: res.data.permissionsGranted,
          })
        );
      } else {
        toast.error(res.error || t('selections.toastPublicizeFailed'));
      }
    });
  };

  // Copy Public Client Gallery Link
  const handleCopyPublicLink = (boardId: string) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const publicUrl = `${origin}/gallery/selection/${boardId}`;
    navigator.clipboard.writeText(publicUrl);
    toast.success(t('selections.toastLinkCopied'));
  };

  // Status Badge Component
  const renderStatusBadge = (status: string) => {
    switch (status) {
      case 'EXTENSION_REQUESTED':
        return (
          <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 flex items-center gap-1 font-semibold animate-pulse">
            <AlertTriangle className="w-3 h-3" />
            {t('selections.statuses.EXTENSION_REQUESTED')}
          </Badge>
        );
      case 'SUBMITTED':
        return (
          <Badge className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 flex items-center gap-1 font-semibold">
            <CheckCircle2 className="w-3 h-3" />
            {t('selections.statuses.SUBMITTED')}
          </Badge>
        );
      case 'IN_PROGRESS':
        return (
          <Badge variant="outline" className="bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20">
            {t('selections.statuses.IN_PROGRESS')}
          </Badge>
        );
      case 'SHARED':
        return (
          <Badge variant="outline" className="bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20">
            {t('selections.statuses.SHARED')}
          </Badge>
        );
      case 'EXPIRED':
        return (
          <Badge variant="destructive" className="flex items-center gap-1 font-semibold">
            <Lock className="w-3 h-3" />
            {t('selections.statuses.EXPIRED')}
          </Badge>
        );
      case 'COMPLETED':
        return (
          <Badge className="bg-emerald-600 text-white flex items-center gap-1">
            <Check className="w-3 h-3 stroke-[3]" />
            {t('selections.statuses.COMPLETED')}
          </Badge>
        );
      default:
        return <Badge variant="outline">{t('selections.statuses.DRAFT')}</Badge>;
    }
  };

  const formatDate = (date: string | Date | undefined | null) => {
    if (!date) return '—';
    return new Date(date).toLocaleDateString(locale === 'en' ? 'en-US' : 'en-IN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex items-center gap-4">
        <Link
          href="/operations"
          className="p-2 border rounded-lg hover:bg-accent transition-colors"
          title={t('selections.backToOperations')}
        >
          <ChevronLeft className="w-5 h-5 text-muted-foreground" />
        </Link>
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{t('selections.pageTitle')}</h1>
          <p className="text-muted-foreground mt-1">
            {t('selections.pageSubtitle')}
          </p>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border border-border/80">
          <CardContent className="p-4 flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-xs text-muted-foreground font-medium">{t('selections.kpiTotalBoards')}</span>
              <p className="text-2xl font-bold tracking-tight">{boards.length}</p>
            </div>
            <div className="p-2.5 rounded-xl bg-primary/10 text-primary">
              <Camera className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border border-border/80">
          <CardContent className="p-4 flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-xs text-muted-foreground font-medium">{t('selections.kpiReadyEditing')}</span>
              <p className="text-2xl font-bold tracking-tight text-emerald-600">{submittedBoards.length}</p>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className={`border ${extensionRequests.length > 0 ? 'border-amber-500/50 bg-amber-500/5' : 'border-border/80'}`}>
          <CardContent className="p-4 flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-xs text-muted-foreground font-medium">{t('selections.kpiExtensionRequests')}</span>
              <p className={`text-2xl font-bold tracking-tight ${extensionRequests.length > 0 ? 'text-amber-600' : ''}`}>
                {extensionRequests.length}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600">
              <AlertTriangle className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border border-border/80">
          <CardContent className="p-4 flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-xs text-muted-foreground font-medium">{t('selections.kpiActiveProofing')}</span>
              <p className="text-2xl font-bold tracking-tight text-purple-600">
                {boards.filter((b) => b.status === 'IN_PROGRESS' || b.status === 'SHARED').length}
              </p>
            </div>
            <div className="p-2.5 rounded-xl bg-purple-500/10 text-purple-600">
              <Clock className="w-5 h-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Extension Requests Notice Banner */}
      {extensionRequests.length > 0 && (
        <Card className="border-amber-500/40 bg-amber-500/10 overflow-hidden">
          <CardContent className="p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-amber-500/20 text-amber-700 dark:text-amber-300 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="text-xs">
                <span className="font-semibold text-amber-900 dark:text-amber-200">
                  {t('selections.extensionBannerTitle', { count: extensionRequests.length })}
                </span>
                <p className="text-amber-800/80 dark:text-amber-300/80 mt-0.5">
                  {t('selections.extensionBannerDesc')}
                </p>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setStatusFilter('EXTENSION_REQUESTED')}
              className="border-amber-500/40 text-amber-900 dark:text-amber-200 text-xs shrink-0"
            >
              {t('selections.filterExtensionsBtn')}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1 max-w-md">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-muted-foreground" />
            <Input
              placeholder={t('selections.searchPlaceholder')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-9 text-xs"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
              statusFilter === 'ALL'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            {t('selections.filterAllCount', { count: boards.length })}
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('SUBMITTED')}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
              statusFilter === 'SUBMITTED'
                ? 'bg-emerald-600 text-white'
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            {t('selections.filterSubmittedCount', { count: submittedBoards.length })}
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('EXTENSION_REQUESTED')}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
              statusFilter === 'EXTENSION_REQUESTED'
                ? 'bg-amber-500 text-white'
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            {t('selections.filterExtensionsCount', { count: extensionRequests.length })}
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('IN_PROGRESS')}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
              statusFilter === 'IN_PROGRESS'
                ? 'bg-purple-600 text-white'
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            {t('selections.filterInProgress')}
          </button>
          <button
            type="button"
            onClick={handleToggleShowArchived}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-colors shrink-0 ${
              showArchived
                ? 'bg-slate-700 text-white'
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            {t('selections.showArchivedBtn')}
          </button>

          <div className="pl-2 border-l border-border/60 flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={handleOpenCreateModal}
              className="h-8 text-xs flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('selections.createBoardBtn')}</span>
            </Button>
            <UniversalUploaderModal
              title={t('selections.uploadMediaModalTitle')}
              description={t('selections.uploadMediaModalDesc')}
              triggerButton={
                <Button size="sm" className="h-8 text-xs flex items-center gap-1.5 shadow-sm">
                  <UploadCloud className="w-3.5 h-3.5" />
                  <span>{t('selections.uploadMediaBtn')}</span>
                </Button>
              }
            />
          </div>
        </div>
      </div>

      {/* Boards Data Table */}
      <Card className="border border-border/80 overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-xs">{t('selections.colSelectionBoard')}</TableHead>
                <TableHead className="text-xs">{t('quotations.customer')}</TableHead>
                <TableHead className="text-xs">{t('quotations.colStatus')}</TableHead>
                <TableHead className="text-xs">{t('selections.colSelectedTotal')}</TableHead>
                <TableHead className="text-xs">{t('selections.colSecurityPin')}</TableHead>
                <TableHead className="text-xs">{t('selections.colExpiryDate')}</TableHead>
                <TableHead className="text-xs text-right">{t('common.actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredBoards.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-32 text-center text-xs text-muted-foreground">
                    {t('selections.emptyBoards')}
                  </TableCell>
                </TableRow>
              ) : (
                filteredBoards.map((board) => {
                  const hasExtensionReq = Boolean(board.extensionRequested || board.status === 'EXTENSION_REQUESTED');
                  return (
                    <TableRow
                      key={board.id}
                      className={cn(
                        'transition-colors',
                        hasExtensionReq
                          ? 'bg-amber-500/10 hover:bg-amber-500/15 border-l-4 border-l-amber-500'
                          : 'hover:bg-muted/40'
                      )}
                    >
                      <TableCell className="font-medium text-xs">
                        <div className="space-y-0.5">
                          <span className="font-semibold text-foreground">{board.title}</span>
                          {board.eventBooking && (
                            <span className="text-[11px] text-muted-foreground block">
                              {t('customers.eventPrefix')} {board.eventBooking.title} ({board.eventBooking.bookingNumber})
                            </span>
                          )}
                          {hasExtensionReq && (
                            <Badge
                              variant="outline"
                              onClick={() => setReviewingExtensionBoard(board)}
                              className="bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40 text-[10px] font-bold cursor-pointer hover:bg-amber-500/30 flex items-center gap-1 w-fit mt-1 animate-pulse"
                            >
                              <AlertTriangle className="w-3 h-3" />
                              {t('selections.extensionReviewBadge')}
                            </Badge>
                          )}
                          {board.isStoragePurged && (
                            <Badge
                              variant="outline"
                              className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 text-[10px] font-semibold flex items-center gap-1 w-fit mt-1"
                            >
                              <ShieldCheck className="w-3 h-3 text-emerald-600" />
                              <span>{t('customers.storageCleared')} ({formatDate(board.purgedAt)})</span>
                            </Badge>
                          )}
                          <DriveFolderAccessControls
                            compact
                            selectionId={board.id}
                            allowDownloads={Boolean(board.allowDownloads)}
                            driveOriginalsFolderId={board.driveOriginalsFolderId}
                            drivePreviewFolderId={board.drivePreviewFolderId}
                            driveOriginalsShared={Boolean(board.driveOriginalsShared)}
                            drivePreviewShared={Boolean(board.drivePreviewShared)}
                            isStoragePurged={Boolean(board.isStoragePurged)}
                            onUpdated={(next) =>
                              setBoards((prev) =>
                                prev.map((b) =>
                                  b.id === board.id ? { ...b, ...next } : b
                                )
                              )
                            }
                          />
                        </div>
                      </TableCell>

                      <TableCell className="text-xs">
                        <div className="space-y-0.5">
                          <span className="font-medium">
                            {board.customer.firstName} {board.customer.lastName}
                          </span>
                          <span className="text-[11px] text-muted-foreground block font-mono">
                            {board.customer.customerCode}
                          </span>
                        </div>
                      </TableCell>

                      <TableCell className="text-xs">
                        {renderStatusBadge(board.status)}
                      </TableCell>

                      <TableCell className="text-xs">
                        <div className="flex items-center gap-2">
                          <div className="font-mono text-xs">
                            <strong className="text-emerald-600">{board.stats.selectedCount}</strong>
                            <span className="text-muted-foreground"> / {board.stats.totalItems}</span>
                          </div>
                          {board.stats.favoriteCount > 0 && (
                            <Badge variant="outline" className="text-[10px] px-1 py-0 bg-amber-500/10 text-amber-600 border-amber-500/20">
                              ★ {board.stats.favoriteCount}
                            </Badge>
                          )}
                        </div>
                      </TableCell>

                      <TableCell className="text-xs font-mono">
                        {board.pinCode ? (
                          <span className="bg-muted px-2 py-0.5 rounded text-[11px] font-semibold tracking-wider">
                            {board.pinCode}
                          </span>
                        ) : (
                          <span className="text-muted-foreground text-[11px]">{t('selections.noPinBadge')}</span>
                        )}
                      </TableCell>

                      <TableCell className="text-xs">
                        <div className="flex flex-col gap-0.5">
                          <span className={board.status === 'EXPIRED' ? 'text-destructive font-medium' : ''}>
                            {formatDate(board.selectionDeadline || board.expiresAt)}
                          </span>
                          {(board.isSelectionLocked || board.isLocked) && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-destructive font-semibold">
                              <Lock className="w-2.5 h-2.5" /> {t('customers.boardLocked')}
                            </span>
                          )}
                        </div>
                      </TableCell>

                      <TableCell className="text-xs text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Copy Link */}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleCopyPublicLink(board.id)}
                            className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
                            title={t('selections.copyPublicLinkTitle')}
                          >
                            <Copy className="w-3.5 h-3.5 mr-1" />
                            {t('selections.linkBtn')}
                          </Button>

                          {/* Audit & Force Drive Permissions */}
                          {!board.isStoragePurged && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleForcePublicize(board.id)}
                              disabled={isPending}
                              className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
                              title={t('selections.publicizeTitle')}
                            >
                              <ShieldCheck className="w-3.5 h-3.5 text-blue-500 mr-1" />
                              <span className="hidden xl:inline">{t('selections.publicizeBtn')}</span>
                            </Button>
                          )}

                          {/* Open Gallery */}
                          <a
                            href={`/gallery/selection/${board.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center h-8 px-2 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-accent"
                            title={t('selections.openGalleryTabTitle')}
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>

                          {/* Set Deadline / Extend Time / Review Request */}
                          {hasExtensionReq ? (
                            <Button
                              variant="default"
                              size="sm"
                              onClick={() => setReviewingExtensionBoard(board)}
                              disabled={isPending}
                              className="h-8 px-2 text-xs font-semibold gap-1 bg-amber-500 hover:bg-amber-600 text-white shadow-sm"
                              title={t('selections.reviewRequestTitle')}
                            >
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>{t('selections.reviewRequestBtn')}</span>
                            </Button>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleOpenDeadlineModal(board)}
                              disabled={isPending}
                              className="h-8 px-2 text-xs font-medium gap-1 text-muted-foreground hover:text-foreground"
                              title={t('selections.setExtendDeadlineTitle')}
                            >
                              <Clock className="w-3.5 h-3.5" />
                              <span>
                                {board.selectionDeadline || board.expiresAt ? t('selections.extendBtn') : t('selections.setDeadlineBtn')}
                              </span>
                            </Button>
                          )}

                        {/* BYOS Folder Tree Auto-Mirror Uploader */}
                        <ByosFolderUploader
                          selectionId={board.id}
                          selectionTitle={board.title}
                          triggerButton={
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 px-2 text-xs flex items-center gap-1 border-violet-500/30 text-violet-600 dark:text-violet-400 hover:bg-violet-500/10"
                              title={t('selections.folderUploadTooltip')}
                            >
                              <FolderUp className="w-3.5 h-3.5" />
                              <span>{t('customers.folderUploadBtn')}</span>
                            </Button>
                          }
                        />

                        {/* Direct Upload to this Selection Board */}
                        <UniversalUploaderModal
                          preSelectedCustomerId={board.customer.id}
                          preSelectedEventBookingId={board.eventBooking?.id}
                          preSelectedSelectionBoardId={board.id}
                          defaultGalleryMode="SELECTION"
                          title={t('selections.uploadPhotosTitle', { title: board.title })}
                          description={t('selections.uploadBoardDesc')}
                          triggerButton={
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 px-2 text-xs flex items-center gap-1 border-primary/30 text-primary hover:bg-primary/10"
                              title={t('selections.uploadBoardTooltip')}
                            >
                              <UploadCloud className="w-3.5 h-3.5" />
                              <span>{t('customers.uploadBtn')}</span>
                            </Button>
                          }
                        />

                        {/* Operator Review & Selection Unlock */}
                        <Button
                          variant={board.status === 'SUBMITTED' ? 'default' : 'outline'}
                          size="sm"
                          onClick={() => handleOpenReview(board)}
                          className={cn(
                            'h-8 px-2.5 text-xs flex items-center gap-1 font-medium',
                            board.status === 'SUBMITTED'
                              ? 'bg-amber-600 hover:bg-amber-700 text-white shadow-xs'
                              : 'border-border text-foreground hover:bg-accent'
                          )}
                          title={t('selections.reviewTooltip')}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{t('selections.reviewBtn')}</span>
                        </Button>

                        <FaceSearchControls
                          selectionId={board.id}
                          selectionTitle={board.title}
                          guestPortalKey={tenantSlug || ''}
                          compact
                        />

                        {/* Export for Lightroom */}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenExport(board)}
                          disabled={board.stats.selectedCount === 0}
                          className="h-8 px-2.5 text-xs flex items-center gap-1 border-primary/30 text-primary hover:bg-primary/10"
                          title={t('selections.exportTooltip')}
                        >
                          <Download className="w-3.5 h-3.5" />
                          {t('selections.exportBtn')}
                        </Button>

                        {/* Edit Board Settings */}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenEditSettingsModal(board)}
                          disabled={isPending}
                          className="h-8 px-2 text-xs flex items-center gap-1"
                          title={t('selections.editBoardTitle')}
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          <span>{t('selections.settingsBtn')}</span>
                        </Button>

                        {/* Archive / Restore Board */}
                        {board.archivedAt ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleConfirmArchiveToggle(board, false)}
                            disabled={isPending}
                            className="h-8 px-2 text-xs flex items-center gap-1 text-emerald-600 border-emerald-500/30 hover:bg-emerald-500/10"
                          >
                            <ArchiveRestore className="w-3.5 h-3.5" />
                            <span>{t('selections.restoreBtn')}</span>
                          </Button>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setArchivingBoard(board)}
                            disabled={isPending}
                            className="h-8 px-2 text-xs flex items-center gap-1 text-muted-foreground hover:text-foreground"
                            title={t('selections.archiveBtn')}
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </Button>
                        )}

                        {/* One-Click Storage Purge */}
                        {board.isStoragePurged ? (
                          <Badge
                            variant="outline"
                            className="h-8 px-2.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/10 flex items-center gap-1.5 cursor-default shrink-0"
                          >
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                            <span>{t('customers.storageCleared')}</span>
                          </Badge>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setPurgingBoard(board);
                              setPurgeConfirmationText('');
                            }}
                            disabled={isPending}
                            className="h-8 px-2 text-xs flex items-center gap-1 border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 hover:border-rose-500/50 shrink-0"
                            title={t('selections.purgeTooltip')}
                          >
                            <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                            <span>🧹 {t('customers.clearCloudStorageBtn')}</span>
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* Editor Export Dialog */}
      <Dialog open={exportModalOpen} onOpenChange={setExportModalOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg">
              <FileSpreadsheet className="w-5 h-5 text-primary" />
              <span>{t('selections.exportModalTitle', { title: exportingBoard?.title || '' })}</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              {t('selections.exportModalDesc')}
            </DialogDescription>
          </DialogHeader>

          {isPending || !exportData ? (
            <div className="py-12 flex flex-col items-center justify-center space-y-3">
              <RefreshCw className="w-6 h-6 animate-spin text-primary" />
              <span className="text-xs text-muted-foreground">{t('selections.compilingPayload')}</span>
            </div>
          ) : (
            <div className="space-y-4 py-2">
              {/* Lightroom Filter Box (Exact Filenames) */}
              <div className="space-y-1.5 p-4 rounded-xl bg-muted/40 border">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5 text-primary">
                    <Camera className="w-3.5 h-3.5" />
                    {t('selections.lightroomFilterHeading', { count: exportData.totalSelected })}
                  </Label>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleCopyLightroom(exportData.lightroomQuery || '')}
                    className="h-7 text-xs flex items-center gap-1"
                  >
                    <Copy className="w-3 h-3" />
                    {t('selections.copyForLightroom')}
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {t('selections.lightroomHint')}
                </p>
                <div className="p-3 bg-background border rounded-lg font-mono text-xs max-h-24 overflow-y-auto break-all select-all">
                  {exportData.lightroomQuery || t('selections.noPhotosSelected')}
                </div>
              </div>

              {/* Lightroom Base Filename Filter Box (No Extensions — RAW + JPG Pairs) */}
              <div className="space-y-1.5 p-4 rounded-xl bg-muted/30 border">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400">
                    <FileCode className="w-3.5 h-3.5" />
                    {t('selections.lightroomBaseFilterHeading', { count: exportData.totalSelected })}
                  </Label>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleCopyLightroom(exportData.lightroomQueryWithoutExt || '')}
                    className="h-7 text-xs flex items-center gap-1"
                  >
                    <Copy className="w-3 h-3" />
                    {t('selections.copyBaseNamesBtn')}
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {t('selections.lightroomBaseHint')}
                </p>
                <div className="p-3 bg-background border rounded-lg font-mono text-xs max-h-24 overflow-y-auto break-all select-all">
                  {exportData.lightroomQueryWithoutExt || t('selections.noPhotosSelected')}
                </div>
              </div>

              {/* Download Buttons Bar */}
              <div className="flex items-center gap-3">
                <Button
                  onClick={handleDownloadCSV}
                  variant="outline"
                  size="sm"
                  className="flex items-center gap-2 text-xs flex-1"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                  <span>{t('selections.downloadCsvBtn')}</span>
                </Button>
                <Button
                  onClick={handleDownloadJSON}
                  variant="outline"
                  size="sm"
                  className="flex items-center gap-2 text-xs flex-1"
                >
                  <FileCode className="w-4 h-4 text-blue-600" />
                  <span>{t('selections.downloadJsonBtn')}</span>
                </Button>
              </div>

              {/* Selected Items & Notes Preview */}
              <div className="space-y-2">
                <Label className="text-xs font-semibold">{t('selections.selectedFilesNotesHeading')}</Label>
                <div className="border rounded-lg max-h-60 overflow-y-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-[11px]">{t('selections.colFilename')}</TableHead>
                        <TableHead className="text-[11px]">{t('selections.colFavorite')}</TableHead>
                        <TableHead className="text-[11px]">{t('selections.colClientNote')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {exportData.items.map((item: SelectionExportItem, idx: number) => (
                        <TableRow key={idx}>
                          <TableCell className="font-mono text-xs">{item.fileName}</TableCell>
                          <TableCell className="text-xs">
                            {item.isFavorite && (
                              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                            )}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {item.clientNote || <span className="text-muted-foreground/40 italic">{t('common.none')}</span>}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setExportModalOpen(false)}>
              {t('common.close')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Set Deadline & Auto-Lock Dialog */}
      <Dialog open={Boolean(extendingBoard)} onOpenChange={(open) => !open && setExtendingBoard(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Clock className="w-4 h-4 text-primary" />
              <span>{t('selections.deadlineModalTitle')}</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              {t('selections.deadlineModalDesc', { title: extendingBoard?.title || '' })}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* Quick Extension Buttons */}
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground font-medium">{t('selections.quickPresets')}</Label>
              <div className="grid grid-cols-4 gap-2">
                {[3, 7, 14, 30].map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => handleApplyQuickDays(days)}
                    className="py-1.5 px-2 rounded-lg border border-border/80 hover:border-primary hover:bg-primary/5 text-xs font-semibold transition-all text-muted-foreground hover:text-foreground"
                  >
                    {t('selections.plusDays', { days })}
                  </button>
                ))}
              </div>
            </div>

            {/* Custom DateTime Picker */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{t('selections.deadlineDateTime')}</Label>
              <Input
                type="datetime-local"
                value={deadlineInput}
                onChange={(e) => setDeadlineInput(e.target.value)}
                className="h-9 text-xs font-mono"
              />
              <p className="text-[11px] text-muted-foreground">
                {t('selections.deadlineLockHint')}
              </p>
            </div>

            {/* Manual Emergency Lock Toggle */}
            <div className="pt-2 border-t border-border/60">
              <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={isLockedManual}
                  onChange={(e) => setIsLockedManual(e.target.checked)}
                  className="rounded border-border text-primary focus:ring-primary w-4 h-4"
                />
                <span className="flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-destructive" />
                  <span>{t('selections.lockImmediatelyLabel')}</span>
                </span>
              </label>
            </div>
          </div>

          <DialogFooter className="pt-2 gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setExtendingBoard(null)}
              disabled={isPending}
            >
              {t('common.cancel')}
            </Button>
            <Button
              size="sm"
              disabled={isPending}
              onClick={handleSaveDeadline}
              className="bg-primary text-primary-foreground font-semibold"
            >
              {isPending && <RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
              <span>{t('selections.saveDeadlineBtn')}</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Review Extension Request Modal */}
      <Dialog
        open={Boolean(reviewingExtensionBoard)}
        onOpenChange={(open) => !open && setReviewingExtensionBoard(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
              <div className="p-2 rounded-lg bg-amber-500/15">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold">
                  {t('selections.extModalTitle')}
                </DialogTitle>
                <DialogDescription className="text-xs">
                  {t('selections.extModalDesc')}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {reviewingExtensionBoard && (
            <div className="space-y-4 py-2">
              {/* Board & Customer Summary */}
              <div className="p-3 rounded-lg bg-muted/50 border text-xs space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">{t('selections.clientColon')}</span>
                  <span className="font-semibold text-foreground">
                    {reviewingExtensionBoard.customer.firstName} {reviewingExtensionBoard.customer.lastName}
                    <span className="ml-1 text-[11px] font-mono text-muted-foreground">
                      ({reviewingExtensionBoard.customer.customerCode})
                    </span>
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">{t('selections.galleryBoardColon')}</span>
                  <span className="font-semibold text-foreground">{reviewingExtensionBoard.title}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">{t('selections.previousDeadlineColon')}</span>
                  <span className="font-mono text-muted-foreground">
                    {formatDate(reviewingExtensionBoard.selectionDeadline || reviewingExtensionBoard.expiresAt)}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">{t('selections.currentStatusColon')}</span>
                  <Badge variant="destructive" className="text-[10px] py-0 px-1.5 h-5">
                    {t('selections.lockedExpiredBadge')}
                  </Badge>
                </div>
              </div>

              {/* Client's Submitted Reason */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold flex items-center gap-1.5 text-foreground">
                  <MessageSquare className="w-3.5 h-3.5 text-amber-600" />
                  {t('selections.clientStatedReason')}
                </Label>
                <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg text-xs leading-relaxed text-amber-950 dark:text-amber-100 font-medium whitespace-pre-wrap italic">
                  &ldquo;{reviewingExtensionBoard.extensionReason || t('selections.noDetailedReason')}&rdquo;
                </div>
              </div>

              {/* Extension Preset Selector */}
              <div className="space-y-2">
                <Label className="text-xs font-semibold">{t('selections.grantAdditionalTime')}</Label>
                <div className="grid grid-cols-4 gap-2">
                  {[3, 7, 14, 30].map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => setExtensionDaysPreset(days)}
                      className={cn(
                        'py-2 px-2.5 rounded-lg border text-xs font-bold transition-all',
                        extensionDaysPreset === days
                          ? 'border-amber-500 bg-amber-500 text-white shadow-sm'
                          : 'border-border/80 hover:border-amber-500/50 hover:bg-muted text-muted-foreground'
                      )}
                    >
                      {t('selections.plusDays', { days })}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {t('selections.extApproveHint', { days: extensionDaysPreset })}
                </p>
              </div>
            </div>
          )}

          <DialogFooter className="pt-2 gap-2 sm:justify-between">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setReviewingExtensionBoard(null)}
              disabled={isPending}
            >
              {t('common.cancel')}
            </Button>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  if (reviewingExtensionBoard) {
                    handleOpenDeadlineModal(reviewingExtensionBoard);
                    setReviewingExtensionBoard(null);
                  }
                }}
                disabled={isPending}
                className="text-xs"
              >
                {t('selections.customDateBtn')}
              </Button>
              <Button
                size="sm"
                disabled={isPending}
                onClick={() => {
                  if (reviewingExtensionBoard) {
                    handleApproveExtension(reviewingExtensionBoard.id, extensionDaysPreset);
                  }
                }}
                className="bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs"
              >
                {isPending && <RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                <span>{t('selections.approveExtendBtn', { days: extensionDaysPreset })}</span>
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Strict Confirmation Alert Dialog: One-Click Storage Purge */}
      <Dialog
        open={Boolean(purgingBoard)}
        onOpenChange={(open) => {
          if (!open) {
            setPurgingBoard(null);
            setPurgeConfirmationText('');
          }
        }}
      >
        <DialogContent className="max-w-md border-rose-500/50 shadow-2xl">
          <DialogHeader>
            <div className="flex items-center gap-2.5 text-rose-600 dark:text-rose-400">
              <div className="p-2 rounded-xl bg-rose-500/15 border border-rose-500/30">
                <Trash2 className="w-5 h-5 text-rose-600" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-rose-600 dark:text-rose-400">
                  {t('customers.purgeDialogTitle')}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground whitespace-pre-line mt-1">
                  {t('customers.purgeDialogWarn', {
                    count: purgingBoard?.stats.totalItems || 0,
                    title: purgingBoard?.title || '',
                  })}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {purgingBoard && (
            <div className="space-y-4 py-2">
              {/* Target Project Summary */}
              <div className="p-3 rounded-lg bg-muted/50 border text-xs space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">{t('customers.selectionBoardLabel')}</span>
                  <span className="font-semibold text-foreground">{purgingBoard.title}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">{t('customers.customerLabel')}</span>
                  <span className="font-semibold text-foreground">
                    {purgingBoard.customer.firstName} {purgingBoard.customer.lastName} ({purgingBoard.customer.customerCode})
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">{t('customers.totalPhotosGalleryLabel')}</span>
                  <span className="font-mono font-bold text-foreground">{purgingBoard.stats.totalItems} {t('customers.assetsUnit')}</span>
                </div>
              </div>

              {/* High Alert Warning Box */}
              <div className="p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-xl space-y-2 text-xs">
                <div className="flex items-start gap-2 text-rose-700 dark:text-rose-300 font-semibold">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{t('customers.importantUndoWarn')}</span>
                </div>
                <p className="text-[11px] text-rose-900/80 dark:text-rose-200/80 leading-relaxed pl-6">
                  {t('customers.purgeDialogNote')}
                </p>
                <div className="pt-1.5 border-t border-rose-500/20 text-[11px] text-emerald-800 dark:text-emerald-300 font-medium flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>{t('customers.purgeDialogNote')}</span>
                </div>
              </div>

              {/* Safety Confirmation Input */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-foreground">
                  {t('customers.purgeConfirmPrompt')} (<strong className="font-mono text-rose-600 select-all">PURGE</strong>)
                </Label>
                <Input
                  value={purgeConfirmationText}
                  onChange={(e) => setPurgeConfirmationText(e.target.value)}
                  placeholder={t('customers.purgePlaceholder')}
                  className="h-9 text-xs font-mono border-rose-500/30 focus-visible:ring-rose-500"
                />
              </div>
            </div>
          )}

          <DialogFooter className="pt-2 gap-2 sm:justify-between">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setPurgingBoard(null);
                setPurgeConfirmationText('');
              }}
              disabled={isPending}
            >
              {t('common.cancel')}
            </Button>
            <Button
              size="sm"
              disabled={isPending || purgeConfirmationText.trim().toUpperCase() !== 'PURGE'}
              onClick={handleConfirmPurgeStorage}
              className="bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs gap-1.5 shadow-sm"
            >
              {isPending ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>{t('customers.purgingCloud')}</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t('customers.permanentlyDeleteFiles')}</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Operator Review & Selection Unlock Dialog */}
      <Dialog open={Boolean(reviewingBoard)} onOpenChange={(open) => !open && setReviewingBoard(null)}>
        <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-6 overflow-hidden">
          <DialogHeader className="shrink-0 pb-3 border-b border-border">
            <div className="flex items-center justify-between gap-4">
              <div>
                <DialogTitle className="flex items-center gap-2 text-lg font-bold">
                  <Eye className="w-5 h-5 text-primary" />
                  <span>{t('selections.reviewModalTitle', { title: reviewingBoard?.title || '' })}</span>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  {t('selections.clientColon')} {reviewingBoard?.customer.firstName} {reviewingBoard?.customer.lastName} ({reviewingBoard?.customer.customerCode}) • {t('selections.reviewModalStatusPrefix')}{' '}
                  <Badge variant="outline" className="ml-1 text-[10px] uppercase font-semibold">
                    {reviewingBoard ? t(`selections.statuses.${reviewingBoard.status}` as any) : ''}
                  </Badge>
                </DialogDescription>
              </div>
              <Badge variant="outline" className="text-xs px-2.5 py-1 bg-primary/10 text-primary border-primary/20 font-bold shrink-0">
                {t('selections.photosSelectedBadge', { count: reviewPhotos.length })}
              </Badge>
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto py-4 space-y-5">
            {/* Gallery Preview Grid */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  {t('selections.submittedPhotoProofs')}
                </Label>
                <span className="text-xs text-muted-foreground">
                  {t('selections.favoritedCount', { count: reviewPhotos.filter((p) => p.isFavorite).length })}
                </span>
              </div>

              {/* Folder Filter Tabs */}
              {!isLoadingReviewPhotos && reviewFolderTabs.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto py-1 scrollbar-none">
                  <button
                    type="button"
                    onClick={() => setReviewFolderTab('ALL')}
                    className={cn(
                      'px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer border transition-colors shrink-0',
                      reviewFolderTab === 'ALL'
                        ? 'bg-primary text-primary-foreground border-primary shadow-2xs'
                        : 'bg-card text-muted-foreground hover:bg-muted border-border/80'
                    )}
                  >
                    {t('selections.allPhotosFilter', { count: reviewPhotos.length })}
                  </button>
                  {reviewFolderTabs.map((f) => (
                    <button
                      key={f.folderName}
                      type="button"
                      onClick={() => setReviewFolderTab(f.folderName)}
                      className={cn(
                        'px-2.5 py-1 rounded-full text-xs font-semibold cursor-pointer border flex items-center gap-1 transition-colors shrink-0',
                        reviewFolderTab === f.folderName
                          ? 'bg-primary text-primary-foreground border-primary shadow-2xs'
                          : 'bg-card text-muted-foreground hover:bg-muted border-border/80'
                      )}
                    >
                      <Folder className="w-3 h-3" />
                      <span>{f.folderName}</span>
                      <span className="text-[10px] opacity-80">({f.count})</span>
                    </button>
                  ))}
                </div>
              )}

              {isLoadingReviewPhotos ? (
                <div className="p-12 text-center text-xs text-muted-foreground">
                  <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-primary" />
                  {t('selections.loadingSubmittedPhotos')}
                </div>
              ) : filteredReviewPhotos.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground border border-dashed rounded-xl">
                  {t('selections.noPhotosFilter')}
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 max-h-[340px] overflow-y-auto p-1 border rounded-xl bg-muted/10">
                  {filteredReviewPhotos.map((photo, idx) => (
                    <div
                      key={photo.storageRecordId || photo.fileName || idx}
                      className="group relative rounded-lg border border-border bg-card overflow-hidden shadow-2xs hover:border-primary/50 transition-all"
                    >
                      <div className="aspect-4/3 w-full bg-muted overflow-hidden relative">
                        {photo.url ? (
                          <img
                            src={photo.url}
                            alt={photo.fileName}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                            loading="lazy"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-xs text-muted-foreground">
                            {photo.fileName}
                          </div>
                        )}
                        {photo.isFavorite && (
                          <div className="absolute top-1.5 right-1.5 p-1 rounded-full bg-amber-500 text-white shadow-xs">
                            <Star className="w-3 h-3 fill-current" />
                          </div>
                        )}
                        {photo.folderPath && photo.folderPath !== 'General' && (
                          <div className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/70 text-white text-[9px] backdrop-blur-xs flex items-center gap-1 font-mono">
                            <Folder className="w-2.5 h-2.5" />
                            <span className="truncate max-w-[100px]">{photo.folderPath}</span>
                          </div>
                        )}
                      </div>
                      <div className="p-2 space-y-1">
                        <div className="text-[11px] font-mono truncate text-foreground font-medium" title={photo.fileName}>
                          {photo.fileName}
                        </div>
                        {photo.clientNote ? (
                          <div className="text-[10px] text-muted-foreground line-clamp-1 italic bg-muted/50 p-1 rounded" title={photo.clientNote}>
                            &ldquo;{photo.clientNote}&rdquo;
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Unlock & Request Changes Section */}
            <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-3">
              <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span className="text-xs font-bold uppercase tracking-wider">
                  {t('selections.unlockChangesHeading')}
                </span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {t('selections.unlockChangesDesc')}
              </p>
              <div className="space-y-1.5">
                <Label htmlFor="operator-notes" className="text-xs font-semibold">
                  {t('selections.operatorNotesLabel')} <span className="text-destructive">*</span>
                </Label>
                <Textarea
                  id="operator-notes"
                  rows={3}
                  placeholder={t('selections.operatorNotesPlaceholder')}
                  value={operatorNotesInput}
                  onChange={(e) => setOperatorNotesInput(e.target.value)}
                  className="text-xs bg-background"
                />
              </div>
            </div>
          </div>

          <DialogFooter className="shrink-0 pt-3 border-t border-border flex items-center justify-between sm:justify-between">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setReviewingBoard(null)}
              disabled={isUnlocking}
            >
              {t('common.close')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={handleUnlockSelection}
              disabled={isUnlocking || !operatorNotesInput.trim()}
              className="gap-1.5 bg-amber-600 hover:bg-amber-700 text-white font-semibold"
            >
              {isUnlocking ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>{t('selections.unlockingBtn')}</span>
                </>
              ) : (
                <>
                  <Unlock className="w-3.5 h-3.5" />
                  <span>{t('selections.unlockChangesBtn')}</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create / Edit Selection Board Settings Modal */}
      <Dialog
        open={createModalOpen}
        onOpenChange={(open) => {
          setCreateModalOpen(open);
          if (!open) setEditingSettingsBoard(null);
        }}
      >
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <SlidersHorizontal className="w-4 h-4 text-primary" />
              <span>
                {editingSettingsBoard
                  ? t('selections.editBoardTitle')
                  : t('selections.createModalTitle')}
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              {editingSettingsBoard
                ? t('selections.editBoardDesc')
                : t('selections.createModalDesc')}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{t('selections.boardTitleLabel')} *</Label>
              <Input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder={t('selections.boardTitlePlaceholder')}
                className="h-9 text-xs"
              />
            </div>

            {!editingSettingsBoard && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">{t('selections.selectCustomerLabel')} *</Label>
                  <select
                    value={newCustomerId}
                    onChange={(e) => {
                      setNewCustomerId(e.target.value);
                      setNewBookingId('');
                    }}
                    disabled={formOptionsLoading}
                    className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs"
                  >
                    <option value="">{t('selections.selectCustomerPlaceholder')}</option>
                    {customerOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.firstName} {c.lastName} ({c.customerCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">{t('selections.linkBookingLabel')}</Label>
                  <select
                    value={newBookingId}
                    onChange={(e) => setNewBookingId(e.target.value)}
                    className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs"
                  >
                    <option value="">{t('selections.noBookingOption')}</option>
                    {bookingOptions
                      .filter((b) => !newCustomerId || b.customerId === newCustomerId)
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.bookingNumber} — {b.title}
                        </option>
                      ))}
                  </select>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">{t('selections.galleryModeLabel')}</Label>
                <select
                  value={newGalleryMode}
                  onChange={(e) => {
                    const mode = e.target.value === 'DELIVERY' ? 'DELIVERY' : 'SELECTION';
                    setNewGalleryMode(mode);
                    setNewAllowDownloads(mode === 'DELIVERY');
                    setNewApplyWatermark(mode !== 'DELIVERY');
                  }}
                  className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs"
                >
                  <option value="SELECTION">{t('selections.modeSelection')}</option>
                  <option value="DELIVERY">{t('selections.modeDelivery')}</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold">{t('selections.pinLabel')}</Label>
                  {editingSettingsBoard && (
                    <button
                      type="button"
                      onClick={() => {
                        setRegeneratePinFlag(true);
                        const generated = String(Math.floor(1000 + Math.random() * 9000));
                        setNewPin(generated);
                      }}
                      className="text-[11px] font-medium text-primary hover:underline"
                    >
                      {t('selections.regeneratePinBtn')}
                    </button>
                  )}
                </div>
                <Input
                  value={newPin}
                  onChange={(e) => {
                    setRegeneratePinFlag(false);
                    setNewPin(e.target.value);
                  }}
                  placeholder={t('selections.pinPlaceholder')}
                  maxLength={10}
                  className="h-9 text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">{t('selections.minSelectionsLabel')}</Label>
                <Input
                  type="number"
                  min={1}
                  value={newMinSelections}
                  onChange={(e) => setNewMinSelections(e.target.value)}
                  placeholder={t('selections.noLimitPlaceholder')}
                  className="h-9 text-xs font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">{t('selections.maxSelectionsLabel')}</Label>
                <Input
                  type="number"
                  min={1}
                  value={newMaxSelections}
                  onChange={(e) => setNewMaxSelections(e.target.value)}
                  placeholder={t('selections.noLimitPlaceholder')}
                  className="h-9 text-xs font-mono"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold">{t('selections.deadlineDateTime')}</Label>
                <div className="flex items-center gap-1">
                  {[7, 14, 30].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => applyPresetDaysToFormDeadline(d)}
                      className="px-2 py-0.5 rounded border text-[10px] font-semibold hover:bg-muted"
                    >
                      {t('selections.plusDays', { days: d })}
                    </button>
                  ))}
                </div>
              </div>
              <Input
                type="datetime-local"
                value={newExpiryDate}
                onChange={(e) => setNewExpiryDate(e.target.value)}
                className="h-9 text-xs font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{t('selections.deadlinePolicyLabel')}</Label>
              <Textarea
                rows={2}
                value={newDeadlinePolicyNote}
                onChange={(e) => setNewDeadlinePolicyNote(e.target.value)}
                placeholder={DEFAULT_DEADLINE_POLICY_NOTE}
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">{t('selections.instructionsLabel')}</Label>
              <Textarea
                rows={2}
                value={newInstructions}
                onChange={(e) => setNewInstructions(e.target.value)}
                placeholder={t('selections.instructionsPlaceholder')}
                className="text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-border/60">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={newApplyWatermark}
                  onChange={(e) => setNewApplyWatermark(e.target.checked)}
                  className="rounded border-border text-primary w-4 h-4"
                />
                <span>{t('selections.applyWatermarkLabel')}</span>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={newAllowDownloads}
                  onChange={(e) => setNewAllowDownloads(e.target.checked)}
                  className="rounded border-border text-primary w-4 h-4"
                />
                <span>{t('selections.allowHighResDownloadsLabel')}</span>
              </label>
            </div>
          </div>

          <DialogFooter className="gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setCreateModalOpen(false);
                setEditingSettingsBoard(null);
              }}
              disabled={isPending}
            >
              {t('common.cancel')}
            </Button>
            <Button
              size="sm"
              onClick={handleSaveBoardForm}
              disabled={isPending || !newTitle.trim() || (!editingSettingsBoard && !newCustomerId)}
              className="font-semibold text-xs"
            >
              {isPending && <RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
              <span>
                {editingSettingsBoard
                  ? t('selections.saveSettingsBtn')
                  : t('selections.createSubmitBtn')}
              </span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Archive Board Confirmation Dialog */}
      <Dialog open={Boolean(archivingBoard)} onOpenChange={(open) => !open && setArchivingBoard(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Archive className="w-4 h-4 text-muted-foreground" />
              <span>{t('selections.archiveConfirmTitle')}</span>
            </DialogTitle>
            <DialogDescription className="text-xs leading-relaxed">
              {t('selections.archiveConfirmDesc', { title: archivingBoard?.title || '' })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setArchivingBoard(null)} disabled={isPending}>
              {t('common.cancel')}
            </Button>
            <Button
              size="sm"
              disabled={isPending}
              onClick={() => archivingBoard && handleConfirmArchiveToggle(archivingBoard, true)}
              className="text-xs font-semibold"
            >
              {t('selections.archiveConfirmBtn')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
