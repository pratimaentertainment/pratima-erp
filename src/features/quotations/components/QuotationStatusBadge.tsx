'use client';

import * as React from 'react';
import { Badge } from '@/components/badges/Badge';
import { getQuotationStatusColor, getQuotationStatusLabel } from '../utils';
import type { QuotationStatus } from '../constants';
import { useTranslation } from '@/providers/i18n-context';

export function QuotationStatusBadge({ status, className }: { status: QuotationStatus; className?: string }) {
  const { t } = useTranslation();
  const normalized = String(status || '').toUpperCase();

  const statusKeyMap: Record<string, string> = {
    DRAFT: 'quotations.statuses.draft',
    SENT: 'quotations.statuses.sent',
    VIEWED: 'quotations.statuses.viewed',
    NEGOTIATION: 'quotations.statuses.negotiation',
    APPROVED: 'quotations.statuses.approved',
    ACCEPTED: 'quotations.statuses.accepted',
    REJECTED: 'quotations.statuses.rejected',
    EXPIRED: 'quotations.statuses.expired',
    CONVERTED: 'quotations.statuses.converted',
  };

  const label = statusKeyMap[normalized] ? t(statusKeyMap[normalized]) : getQuotationStatusLabel(status);

  return (
    <Badge variant={getQuotationStatusColor(status)} className={className}>
      {label}
    </Badge>
  );
}
