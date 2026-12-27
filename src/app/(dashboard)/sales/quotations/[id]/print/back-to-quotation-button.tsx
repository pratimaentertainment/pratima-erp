'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useTranslation } from '@/providers/i18n-context';

export function BackToQuotationButton({ href }: { href: string }) {
  const { t } = useTranslation();

  return (
    <Link href={href}>
      <Button variant="ghost" size="sm" className="gap-2 text-slate-600 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" />
        <span>{t('quotations.backToQuotation')}</span>
      </Button>
    </Link>
  );
}
