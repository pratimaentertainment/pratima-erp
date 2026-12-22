'use client';

import React, { useMemo, useState } from 'react';
import { ChevronDown, HelpCircle } from 'lucide-react';
import type { StorefrontFaqItem } from '@/lib/validations/storefront-config.schema';
import { resolveStorefrontFaqs } from '@/lib/storefront/phase2-helpers';
import { cn } from '@/lib/utils';

export interface StorefrontFaqProps {
  studioName: string;
  customFaqs?: StorefrontFaqItem[];
  show?: boolean;
  className?: string;
}

export function StorefrontFaq({
  studioName,
  customFaqs,
  show = true,
  className,
}: StorefrontFaqProps) {
  const items = useMemo(
    () => resolveStorefrontFaqs(customFaqs, studioName),
    [customFaqs, studioName]
  );
  const [openId, setOpenId] = useState<string | null>(items[0]?.id ?? null);

  if (!show || items.length === 0) {
    return null;
  }

  return (
    <section
      id="faq"
      aria-label="Frequently Asked Questions"
      className={cn('py-20 sm:py-24 border-b border-border/60 bg-background scroll-mt-20', className)}
    >
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="text-center space-y-2.5 max-w-2xl mx-auto">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Booking Clarity</span>
          </div>
          <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-foreground">
            Frequently Asked Questions
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Common answers about booking dates, coverage, and delivery with{' '}
            <strong className="text-foreground">{studioName}</strong>.
          </p>
        </div>

        <div className="space-y-3">
          {items.map((item) => {
            const isOpen = openId === item.id;
            const triggerId = `faq-trigger-${item.id}`;
            const panelId = `faq-panel-${item.id}`;

            return (
              <div
                key={item.id}
                className="rounded-2xl border border-border/80 bg-card overflow-hidden transition-colors"
              >
                <button
                  id={triggerId}
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpenId(isOpen ? null : item.id)}
                  className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left hover:bg-muted/40 transition-colors cursor-pointer"
                >
                  <span className="text-sm sm:text-base font-bold text-foreground leading-snug">
                    {item.question}
                  </span>
                  <ChevronDown
                    className={cn(
                      'w-4 h-4 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none',
                      isOpen && 'rotate-180 text-primary'
                    )}
                  />
                </button>

                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={triggerId}
                  hidden={!isOpen}
                  className="px-5 pb-4 pt-1 border-t border-border/50 text-xs sm:text-sm text-muted-foreground leading-relaxed"
                >
                  {item.answer}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
