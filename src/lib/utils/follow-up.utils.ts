/**
 * Pure shared utilities for Follow-Up partitioning, sorting, bucket evaluation,
 * and readable Activity Timeline labels across Server & Client components.
 */

export const ACTIVE_FOLLOW_UP_STATUSES = ['PENDING', 'RESCHEDULED'] as const;
export const CLOSED_LEAD_STATUSES = ['WON', 'LOST'] as const;

export function isActiveFollowUpStatus(status?: string | null): boolean {
  return status === 'PENDING' || status === 'RESCHEDULED';
}

export function isClosedLeadStatus(status?: string | null): boolean {
  return status === 'WON' || status === 'LOST';
}

function toTimestampMs(value?: Date | string | null): number {
  if (!value) return 0;
  const ts = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(ts) ? ts : 0;
}

export function sortActiveFollowUpsAsc<T extends { followUpDate: Date | string }>(items: T[]): T[] {
  return [...items].sort((a, b) => toTimestampMs(a.followUpDate) - toTimestampMs(b.followUpDate));
}

export function sortCompletedFollowUpsDesc<
  T extends {
    completedAt?: Date | string | null;
    updatedAt?: Date | string | null;
    followUpDate: Date | string;
  },
>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const aMs = toTimestampMs(a.completedAt) || toTimestampMs(a.updatedAt) || toTimestampMs(a.followUpDate);
    const bMs = toTimestampMs(b.completedAt) || toTimestampMs(b.updatedAt) || toTimestampMs(b.followUpDate);
    return bMs - aMs;
  });
}

export function partitionLeadFollowUps<
  T extends {
    status: string;
    followUpDate: Date | string;
    completedAt?: Date | string | null;
    updatedAt?: Date | string | null;
  },
>(items: T[]): { active: T[]; completed: T[] } {
  const activeRaw: T[] = [];
  const completedRaw: T[] = [];

  for (const item of items) {
    if (isActiveFollowUpStatus(item.status)) {
      activeRaw.push(item);
    } else {
      completedRaw.push(item);
    }
  }

  return {
    active: sortActiveFollowUpsAsc(activeRaw),
    completed: sortCompletedFollowUpsDesc(completedRaw),
  };
}

export function getFollowUpUrgencyBucket(
  followUpDate: Date | string,
  referenceNowIso: string
): 'overdue' | 'today' | 'upcoming' {
  const now = new Date(referenceNowIso);
  const nowMs = now.getTime();
  const itemDate = followUpDate instanceof Date ? followUpDate : new Date(followUpDate);
  const itemMs = itemDate.getTime();
  if (!Number.isFinite(itemMs) || !Number.isFinite(nowMs)) return 'upcoming';

  const todayStartMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
  const todayEndMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();

  if (itemMs < todayStartMs || itemMs < nowMs) {
    // Note: past timestamp earlier today is still shown in Today column on the Kanban board,
    // while urgency pill indicates Overdue if before now.
    if (itemMs < todayStartMs) return 'overdue';
    if (itemMs <= todayEndMs) return 'today';
  }
  if (itemMs >= todayStartMs && itemMs <= todayEndMs) return 'today';
  return 'upcoming';
}

const TIMELINE_ACTION_LABELS: Record<string, string> = {
  LEAD_CREATED: 'Lead Created',
  LEAD_UPDATED: 'Lead Updated',
  LEAD_DELETED: 'Lead Deleted',
  LEAD_CONVERTED: 'Lead Converted',
  FOLLOW_UP_CREATED: 'Follow-up Scheduled',
  FOLLOW_UP_COMPLETED: 'Follow-up Completed',
  FOLLOW_UP_RESCHEDULED: 'Follow-up Rescheduled',
  FOLLOW_UP_UPDATED: 'Follow-up Updated',
  FOLLOW_UP_DELETED: 'Follow-up Deleted',
  QUOTATION_CREATED: 'Quotation Created',
  QUOTATION_UPDATED: 'Quotation Updated',
  QUOTATION_SENT: 'Quotation Sent',
  QUOTATION_ACCEPTED: 'Quotation Accepted',
  QUOTATION_REJECTED: 'Quotation Rejected',
  BOOKING_CONFIRMED: 'Booking Confirmed',
  CUSTOMER_CONFIRMED_VIA_LEAD: 'Customer Confirmed',
};

export function formatTimelineActionLabel(action?: string | null): string {
  if (!action) return 'Activity Logged';
  const normalized = action.trim().toUpperCase();
  if (TIMELINE_ACTION_LABELS[normalized]) {
    return TIMELINE_ACTION_LABELS[normalized];
  }
  return normalized
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}
