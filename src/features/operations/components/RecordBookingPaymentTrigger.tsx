'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { CreditCard } from 'lucide-react';
import { RecordBookingPaymentModal } from './RecordBookingPaymentModal';
import { useTranslation } from '@/providers/i18n-context';

export interface RecordBookingPaymentTriggerProps {
  bookingId: string;
  bookingNumber?: string;
  clientName?: string;
  totalAmount?: number;
  paidAmount?: number;
  balanceDue?: number;
  hasInvoice?: boolean;
  invoiceNumber?: string | null;
  buttonText?: string;
  variant?: 'default' | 'outline' | 'secondary' | 'ghost' | 'link';
  size?: 'default' | 'sm' | 'lg' | 'icon';
  className?: string;
}

export function RecordBookingPaymentTrigger({
  bookingId,
  bookingNumber,
  clientName,
  totalAmount,
  paidAmount,
  balanceDue,
  hasInvoice,
  invoiceNumber,
  buttonText,
  variant = 'outline',
  size = 'sm',
  className = '',
}: RecordBookingPaymentTriggerProps) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = React.useState(false);

  return (
    <>
      <Button
        variant={variant}
        size={size}
        onClick={() => setIsOpen(true)}
        className={`gap-1.5 font-medium ${className}`}
      >
        <CreditCard className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
        <span>{buttonText || t('bookings.recordPayment')}</span>
      </Button>

      {isOpen && (
        <RecordBookingPaymentModal
          isOpen={isOpen}
          onClose={() => setIsOpen(false)}
          bookingId={bookingId}
          bookingNumber={bookingNumber}
          clientName={clientName}
          initialTotalAmount={totalAmount}
          initialPaidAmount={paidAmount}
          initialBalanceDue={balanceDue}
          initialHasInvoice={hasInvoice}
          initialInvoiceNumber={invoiceNumber}
        />
      )}
    </>
  );
}
