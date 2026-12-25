'use client';

import * as React from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { ShieldCheck, Lock } from 'lucide-react';
import { useTranslation } from '@/providers/i18n-context';

export interface QuotationLockedNoticeProps {
  quotationId: string;
  quoteCode: string;
  status: string;
  bookingId?: string | null;
  bookingNumber?: string | null;
  invoiceNumber?: string | null;
}

export function QuotationLockedNotice({
  quotationId,
  quoteCode,
  status,
  bookingId,
  bookingNumber,
  invoiceNumber,
}: QuotationLockedNoticeProps) {
  const { t } = useTranslation();

  return (
    <div className="container max-w-3xl py-10 px-4">
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 dark:bg-amber-950/30 dark:border-amber-900 p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-foreground">{t('quotations.lockedTitle')}</h1>
            <p className="text-sm text-muted-foreground">
              {t('quotations.lockedDescPrefix')}{' '}
              <span className="font-mono font-semibold text-foreground">{quoteCode}</span>{' '}
              {t('quotations.lockedDescAlready')}{' '}
              <span className="font-semibold text-foreground">{status}</span>
              {bookingId ? ` ${t('quotations.lockedDescBooking', { code: bookingNumber || '' })}` : ''}
              {invoiceNumber ? ` ${t('quotations.lockedDescInvoice', { code: invoiceNumber })}` : ''}.{' '}
              {t('quotations.lockedDescEnd')}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 pt-2">
          <Link href={`/sales/quotations/${quotationId}`}>
            <Button variant="default" size="sm">{t('quotations.backToQuotation')}</Button>
          </Link>
          {bookingId && (
            <Link href={`/operations/bookings/${bookingId}`}>
              <Button variant="outline" size="sm">
                <ShieldCheck className="w-3.5 h-3.5 mr-1.5" />
                {t('quotations.openBooking')}
              </Button>
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
