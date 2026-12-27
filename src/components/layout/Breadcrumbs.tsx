'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { ChevronRight, Home } from 'lucide-react';
import { useTranslation } from '@/providers/i18n-context';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface BreadcrumbContextValue {
  overrides: Record<string, string>;
  setOverride: (segment: string, label: string) => void;
  clearOverride: (segment: string) => void;
}

const BreadcrumbContext = React.createContext<BreadcrumbContextValue>({
  overrides: {},
  setOverride: () => {},
  clearOverride: () => {},
});

export function BreadcrumbProvider({ children }: { children: React.ReactNode }) {
  const [overrides, setOverrides] = React.useState<Record<string, string>>({});

  const setOverride = React.useCallback((segment: string, label: string) => {
    setOverrides((prev) => {
      if (prev[segment] === label) return prev;
      return { ...prev, [segment]: label };
    });
  }, []);

  const clearOverride = React.useCallback((segment: string) => {
    setOverrides((prev) => {
      if (!(segment in prev)) return prev;
      const next = { ...prev };
      delete next[segment];
      return next;
    });
  }, []);

  const value = React.useMemo(
    () => ({ overrides, setOverride, clearOverride }),
    [overrides, setOverride, clearOverride]
  );

  return <BreadcrumbContext.Provider value={value}>{children}</BreadcrumbContext.Provider>;
}

/**
 * Allows Server/Client detail pages (like /leads/[id]) to display human-readable
 * codes (e.g. LED-0002) instead of raw UUID segments in the global header breadcrumb.
 */
export function BreadcrumbLabelOverride({
  segment,
  label,
}: {
  segment: string;
  label: string;
}) {
  const { setOverride, clearOverride } = React.useContext(BreadcrumbContext);

  React.useEffect(() => {
    if (segment && label) {
      setOverride(segment, label);
    }
    return () => {
      if (segment) {
        clearOverride(segment);
      }
    };
  }, [segment, label, setOverride, clearOverride]);

  return null;
}

export function Breadcrumbs() {
  const pathname = usePathname();
  const { overrides } = React.useContext(BreadcrumbContext);
  const { t } = useTranslation();

  // Route-specific clean crumbs for consolidated sidebar entries
  if (pathname === '/operations/follow-ups') {
    return (
      <nav aria-label={t('shell.breadcrumbAria')} className="flex items-center text-sm text-muted-foreground">
        <Link
          href="/dashboard"
          className="hover:text-foreground transition-colors flex items-center"
          aria-label={t('shell.breadcrumbHome')}
        >
          <Home size={14} />
        </Link>
        <ChevronRight size={14} className="mx-1 opacity-50" />
        <Link href="/dashboard" className="hover:text-foreground transition-colors">
          {t('nav.dashboard')}
        </Link>
        <ChevronRight size={14} className="mx-1 opacity-50" />
        <span className="font-medium text-foreground" aria-current="page">
          {t('nav.followUps')}
        </span>
      </nav>
    );
  }

  const segments = pathname.split('/').filter(Boolean);

  if (segments.length === 0) {
    return <div className="text-sm font-medium text-foreground">{t('nav.dashboard')}</div>;
  }

  return (
    <nav aria-label={t('shell.breadcrumbAria')} className="flex items-center text-sm text-muted-foreground">
      <Link
        href="/"
        className="hover:text-foreground transition-colors flex items-center"
        aria-label={t('shell.breadcrumbHome')}
      >
        <Home size={14} />
      </Link>

      {segments.map((segment, index) => {
        const href = `/${segments.slice(0, index + 1).join('/')}`;
        const isLast = index === segments.length - 1;

        const overrideLabel = overrides[segment];
        const formattedSegment =
          overrideLabel ||
          (UUID_REGEX.test(segment)
            ? t('shell.breadcrumbDetails')
            : segment.charAt(0).toUpperCase() + segment.slice(1).replace(/-/g, ' '));

        return (
          <React.Fragment key={href}>
            <ChevronRight size={14} className="mx-1 opacity-50" />
            {isLast ? (
              <span className="font-medium text-foreground" aria-current="page">
                {formattedSegment}
              </span>
            ) : (
              <Link href={href} className="hover:text-foreground transition-colors">
                {formattedSegment}
              </Link>
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
}
