'use client';

import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, RefreshCw, LifeBuoy } from 'lucide-react';
import { buildErrorRef, reportClientError } from '@/lib/monitoring/error-reporter';
import { getSupportReportUrl } from '@/config/support';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const errorRef = useMemo(() => buildErrorRef(error, 'global-error'), [error]);
  const [pagePath] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : ''
  );

  useEffect(() => {
    reportClientError(error, {
      source: 'global-error',
      url: pagePath || undefined,
      digest: error?.digest,
    });
  }, [error, pagePath]);

  const reportHref = getSupportReportUrl({
    url: pagePath || undefined,
    ref: errorRef,
  });

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#fafafa',
          color: '#18181b',
          fontFamily:
            "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
          padding: '24px',
        }}
      >
        <div
          style={{
            maxWidth: '480px',
            width: '100%',
            backgroundColor: '#ffffff',
            border: '1px solid #e4e4e7',
            borderRadius: '16px',
            padding: '28px',
            boxShadow: '0 10px 30px rgba(0, 0, 0, 0.06)',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              width: '48px',
              height: '48px',
              margin: '0 auto 14px',
              borderRadius: '9999px',
              backgroundColor: '#fef2f2',
              color: '#dc2626',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <AlertTriangle size={24} />
          </div>
          <h1 style={{ margin: '0 0 8px', fontSize: '20px', fontWeight: 600 }}>
            Something went wrong
          </h1>
          <p
            style={{
              margin: '0 0 18px',
              fontSize: '14px',
              lineHeight: 1.5,
              color: '#52525b',
            }}
          >
            FRAMIQ ran into an unexpected hiccup while loading this page. Your
            studio data is safe — try refreshing below or send this reference
            code to support.
          </p>

          <div
            style={{
              display: 'inline-block',
              marginBottom: '20px',
              padding: '6px 12px',
              borderRadius: '8px',
              backgroundColor: '#f4f4f5',
              border: '1px solid #e4e4e7',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: '12px',
              fontWeight: 600,
              color: '#3f3f46',
            }}
          >
            Reference: {errorRef}
          </div>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '10px',
              justifyContent: 'center',
            }}
          >
            <button
              type="button"
              onClick={() => reset()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 16px',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: '#18181b',
                color: '#ffffff',
                fontSize: '14px',
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              <RefreshCw size={15} />
              Try Again
            </button>
            <a
              href={reportHref}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 16px',
                borderRadius: '8px',
                border: '1px solid #d4d4d8',
                backgroundColor: '#ffffff',
                color: '#18181b',
                fontSize: '14px',
                fontWeight: 500,
                textDecoration: 'none',
              }}
            >
              <LifeBuoy size={15} />
              Report this Problem
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
