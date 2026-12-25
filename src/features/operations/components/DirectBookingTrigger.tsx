'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Sparkles } from 'lucide-react';
import { DirectBookingModal } from './DirectBookingModal';
import { useTranslation } from '@/providers/i18n-context';

export interface DirectBookingTriggerProps {
  className?: string;
  variant?: 'default' | 'outline' | 'secondary';
  size?: 'default' | 'sm' | 'lg';
  buttonText?: string;
  initialDate?: string;
  onSuccess?: (bookingId: string) => void;
}

export function DirectBookingTrigger({
  className,
  variant = 'default',
  size = 'default',
  buttonText,
  initialDate,
  onSuccess,
}: DirectBookingTriggerProps) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = React.useState(false);

  return (
    <>
      <Button
        onClick={() => setIsOpen(true)}
        variant={variant}
        size={size}
        className={className || 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs gap-2 font-medium'}
      >
        <Sparkles className="w-4 h-4" />
        {buttonText || t('bookings.directBookingBtn')}
      </Button>

      <DirectBookingModal
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        initialDate={initialDate}
        onSuccess={onSuccess}
      />
    </>
  );
}
