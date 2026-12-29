export interface ClientPortalBoardSummary {
  id: string;
  title: string;
  status: string;
  galleryMode: 'SELECTION' | 'DELIVERY' | string;
  allowDownloads?: boolean;
  expiresAt?: string | null;
  itemCount: number;
  eventBookingTitle?: string | null;
  eventBookingNumber?: string | null;
}

export interface ActionCenterCta {
  label: string;
  href: string;
  boardId: string;
  galleryMode: 'SELECTION' | 'DELIVERY';
  variant: 'default' | 'emerald' | 'outline';
}

export interface ClientBoardStatusBadge {
  label: string;
  tone: 'emerald' | 'primary' | 'amber' | 'neutral';
}

const HIDDEN_CLIENT_BOARD_STATUSES = new Set([
  'ARCHIVED',
  'CANCELLED',
  'HIDDEN',
  'DELETED',
]);

/**
 * Filters selection/delivery boards for public Client Portal display.
 * - Hides 0-image placeholder boards (e.g. auto-created DRAFT Photo Selection rows before upload).
 * - Preserves any non-empty board (photoCount > 0) even if legacy DB status is 'DRAFT'.
 */
export function filterClientVisibleBoards<T extends ClientPortalBoardSummary>(
  boards: readonly T[]
): T[] {
  if (!Array.isArray(boards) || boards.length === 0) return [];

  return boards.filter((board) => {
    const normalizedStatus = String(board.status || '').trim().toUpperCase();
    if (HIDDEN_CLIENT_BOARD_STATUSES.has(normalizedStatus)) {
      return false;
    }
    const count = Number(board.itemCount || 0);
    return Number.isFinite(count) && count > 0;
  });
}

/**
 * Maps DB selection/delivery board metadata to accurate, non-confusing client-facing status pills.
 * Never surfaces raw 'Draft' onto a live gallery that already contains uploaded photos.
 */
export function getClientBoardStatusLabel(
  board: Pick<ClientPortalBoardSummary, 'status' | 'galleryMode' | 'itemCount' | 'allowDownloads'>
): ClientBoardStatusBadge {
  const isDelivery = String(board.galleryMode || '').trim().toUpperCase() === 'DELIVERY';
  const status = String(board.status || '').trim().toUpperCase();
  const hasItems = Number(board.itemCount || 0) > 0;

  if (status === 'EXPIRED') {
    return { label: 'Expired', tone: 'amber' };
  }
  if (status === 'EXTENSION_REQUESTED') {
    return { label: 'Extension Requested', tone: 'amber' };
  }
  if (status === 'SUBMITTED') {
    return { label: 'Submitted', tone: 'emerald' };
  }
  if (status === 'COMPLETED') {
    return { label: isDelivery ? 'Delivered' : 'Completed', tone: 'emerald' };
  }

  if (isDelivery) {
    if (!hasItems && status === 'DRAFT') {
      return { label: 'Preparing', tone: 'neutral' };
    }
    return {
      label: board.allowDownloads === false ? 'View Only' : 'Ready',
      tone: 'emerald',
    };
  }

  if (status === 'IN_PROGRESS') {
    return { label: 'In Progress', tone: 'primary' };
  }
  if (hasItems || status === 'SHARED') {
    return { label: 'Selection Open', tone: 'primary' };
  }
  if (status === 'DRAFT') {
    return { label: 'Preparing', tone: 'neutral' };
  }

  const formatted = status
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());

  return { label: formatted || 'Ready', tone: 'neutral' };
}

/**
 * Returns honest access-mode description matching actual Stage 3A/3B download behavior.
 */
export function getClientBoardAccessModeLabel(
  board: Pick<ClientPortalBoardSummary, 'galleryMode' | 'allowDownloads' | 'itemCount'>
): string {
  const isDelivery = String(board.galleryMode || '').trim().toUpperCase() === 'DELIVERY';
  if (!isDelivery) {
    return 'Shortlist Proofing';
  }
  if (board.allowDownloads === false) {
    return 'View-Only Vault';
  }
  const count = Number(board.itemCount || 0);
  if (count > 50) {
    return 'High-Res Batch Downloads';
  }
  return 'High-Res Downloads';
}

/**
 * Resolves the primary Action Center CTA button from visible (non-empty) boards and booking stage.
 * - Returns null when no visible boards exist (e.g. Shoot Countdown before photos are uploaded).
 * - Prioritizes active non-empty DELIVERY vault on Media Delivered or whenever deliverables exist.
 */
export function resolveActionCenterCta(
  bookingJourneyStatus: string | null | undefined,
  visibleBoardsInput: readonly ClientPortalBoardSummary[]
): ActionCenterCta | null {
  const visibleBoards = filterClientVisibleBoards(visibleBoardsInput);
  if (visibleBoards.length === 0) {
    return null;
  }

  const stage = String(bookingJourneyStatus || '').trim().toUpperCase();
  const deliveryBoards = visibleBoards
    .filter((b) => String(b.galleryMode || '').trim().toUpperCase() === 'DELIVERY')
    .sort((a, b) => Number(b.itemCount || 0) - Number(a.itemCount || 0));

  const selectionBoards = visibleBoards
    .filter((b) => String(b.galleryMode || '').trim().toUpperCase() !== 'DELIVERY')
    .sort((a, b) => {
      const aDone = ['SUBMITTED', 'COMPLETED'].includes(String(a.status || '').toUpperCase()) ? 1 : 0;
      const bDone = ['SUBMITTED', 'COMPLETED'].includes(String(b.status || '').toUpperCase()) ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      return Number(b.itemCount || 0) - Number(a.itemCount || 0);
    });

  const preferDelivery =
    stage === 'DELIVERED' ||
    stage === 'COMPLETED' ||
    (stage !== 'SELECTION_PENDING' && deliveryBoards.length > 0);

  if (preferDelivery && deliveryBoards.length > 0) {
    const primary = deliveryBoards[0];
    return {
      label: primary.allowDownloads === false ? 'View Deliverables Vault' : 'Download Soft Copies',
      href: `/gallery/selection/${primary.id}`,
      boardId: primary.id,
      galleryMode: 'DELIVERY',
      variant: 'emerald',
    };
  }

  if (selectionBoards.length > 0) {
    const primary = selectionBoards[0];
    const isActiveSelectionStage = stage === 'SELECTION_PENDING';
    return {
      label: isActiveSelectionStage ? 'Select Your Photos' : 'Open Selection Gallery',
      href: `/gallery/selection/${primary.id}`,
      boardId: primary.id,
      galleryMode: 'SELECTION',
      variant: isActiveSelectionStage ? 'default' : 'outline',
    };
  }

  if (deliveryBoards.length > 0) {
    const primary = deliveryBoards[0];
    return {
      label: primary.allowDownloads === false ? 'View Deliverables Vault' : 'Download Soft Copies',
      href: `/gallery/selection/${primary.id}`,
      boardId: primary.id,
      galleryMode: 'DELIVERY',
      variant: 'emerald',
    };
  }

  return null;
}
