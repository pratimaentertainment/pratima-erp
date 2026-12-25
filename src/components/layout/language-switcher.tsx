'use client';

import * as React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Globe, Search } from 'lucide-react';
import { INDIAN_LANGUAGES } from '@/lib/i18n/languages';
import { useTranslation } from '@/providers/i18n-context';
import { cn } from '@/lib/utils';

export function LanguageSwitcher() {
  const { locale, languageMeta, isLoadingLocale, setLocale, t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      const timer = window.setTimeout(() => {
        searchInputRef.current?.focus();
      }, 10);
      return () => window.clearTimeout(timer);
    }
  }, [open]);

  const { readyLanguages, comingSoonLanguages } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = INDIAN_LANGUAGES.filter((lang) => {
      if (!q) return true;
      return (
        lang.englishName.toLowerCase().includes(q) ||
        lang.nativeName.toLowerCase().includes(q) ||
        lang.code.toLowerCase().includes(q) ||
        lang.script.toLowerCase().includes(q) ||
        lang.shortLabel.toLowerCase().includes(q)
      );
    });

    return {
      readyLanguages: matches.filter((lang) => lang.status === 'ready'),
      comingSoonLanguages: matches.filter((lang) => lang.status === 'coming_soon'),
    };
  }, [query]);

  const handleSelectLocale = async (code: string) => {
    setOpen(false);
    setQuery('');
    await setLocale(code);
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => {
          setOpen((prev) => !prev);
          if (open) setQuery('');
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={t('topbar.languageSwitcherTitle')}
        title={t('topbar.languageSwitcherTitle')}
        className={cn(
          'inline-flex h-8 sm:h-9 items-center gap-1.5 rounded-md border border-border/60 bg-muted/40 hover:bg-muted/70 px-2 sm:px-2.5 text-xs font-medium text-foreground transition-colors cursor-pointer shrink-0',
          isLoadingLocale && 'opacity-75'
        )}
      >
        <Globe className="h-3.5 w-3.5 text-primary shrink-0" />
        <span className="md:hidden font-semibold tracking-tight">{languageMeta.shortLabel}</span>
        <span className="hidden md:inline font-medium">{languageMeta.nativeName}</span>
        <ChevronDown className={cn('h-3 w-3 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t('topbar.languageSwitcherTitle')}
          className="absolute right-0 mt-2 w-72 sm:w-80 rounded-xl border border-border bg-popover text-popover-foreground shadow-xl z-50 overflow-hidden animate-in fade-in-0 zoom-in-95"
        >
          {/* Search Bar */}
          <div className="p-2.5 border-b border-border/70 bg-muted/20">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('topbar.languageSearchPlaceholder')}
                className="w-full h-8 rounded-md border border-border bg-background pl-8 pr-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
          </div>

          {/* Language List */}
          <div className="max-h-80 overflow-y-auto p-1.5 space-y-2">
            {readyLanguages.length === 0 && comingSoonLanguages.length === 0 ? (
              <div className="py-6 text-center text-xs text-muted-foreground">
                {t('topbar.noLanguagesMatch')}
              </div>
            ) : (
              <>
                {readyLanguages.length > 0 && (
                  <div>
                    <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {t('topbar.readyLanguagesHeading')}
                    </div>
                    <div className="space-y-0.5">
                      {readyLanguages.map((lang) => {
                        const isActive = lang.code === locale;
                        return (
                          <button
                            key={lang.code}
                            type="button"
                            onClick={() => void handleSelectLocale(lang.code)}
                            className={cn(
                              'w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer',
                              isActive
                                ? 'bg-primary/10 text-primary font-semibold'
                                : 'text-foreground hover:bg-muted/70'
                            )}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="inline-flex h-6 min-w-8 items-center justify-center rounded border border-border/70 bg-background px-1 text-[10px] font-semibold text-foreground shrink-0">
                                {lang.shortLabel}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate font-medium leading-tight">{lang.nativeName}</p>
                                <p className="truncate text-[11px] text-muted-foreground leading-tight">
                                  {lang.englishName}
                                </p>
                              </div>
                            </div>
                            {isActive && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {comingSoonLanguages.length > 0 && (
                  <div className="pt-1 border-t border-border/60">
                    <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {t('topbar.comingSoonLanguagesHeading')}
                    </div>
                    <div className="space-y-0.5">
                      {comingSoonLanguages.map((lang) => (
                        <div
                          key={lang.code}
                          aria-disabled="true"
                          className="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground/80 opacity-75 select-none"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="inline-flex h-6 min-w-8 items-center justify-center rounded border border-border/50 bg-muted/40 px-1 text-[10px] font-medium shrink-0">
                              {lang.shortLabel}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate font-medium text-foreground/75 leading-tight">
                                {lang.nativeName}
                              </p>
                              <p className="truncate text-[10px] text-muted-foreground leading-tight">
                                {lang.englishName} • {lang.script}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {lang.dir === 'rtl' && (
                              <span className="rounded bg-muted px-1 py-0.5 text-[9px] font-mono uppercase text-muted-foreground">
                                {t('topbar.rtlTag')}
                              </span>
                            )}
                            <span className="rounded-full border border-border bg-muted/50 px-1.5 py-0.5 text-[9px] font-medium text-muted-foreground">
                              {t('topbar.comingSoonBadge')}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Rollout Note */}
          <div className="px-3 py-2 border-t border-border/70 bg-muted/20 text-[10px] text-muted-foreground leading-snug">
            {t('topbar.comingSoonNote')}
          </div>
        </div>
      )}
    </div>
  );
}
