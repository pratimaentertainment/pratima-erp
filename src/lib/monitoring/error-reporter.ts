export interface ErrorReportContext {
  source: 'global-error' | 'dashboard-error' | 'server' | 'client';
  url?: string;
  digest?: string;
  tenantId?: string;
  userId?: string;
}

export interface SanitizedErrorReport {
  ref: string;
  source: ErrorReportContext['source'];
  message: string;
  name: string;
  digest?: string;
  url?: string;
  timestamp: string;
}

interface ParsedSentryDsn {
  ingestUrl: string;
  publicKey: string;
}

/**
 * Generates a short deterministic reference ID (ERR-XXXXXX) for support tickets
 * without exposing raw stack traces or database strings to end users.
 */
export function buildErrorRef(error: { message?: string; digest?: string }, fallbackSeed?: string): string {
  const input = `${error.digest ?? ''}|${error.message ?? ''}|${fallbackSeed ?? ''}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).toUpperCase().padStart(6, '0').slice(0, 6);
  return `ERR-${hex}`;
}

/**
 * Parses a Sentry DSN (`https://<key>@<host>/<projectId>`) into a store endpoint.
 * Returns null if unset or malformed so error reporting stays safely dormant.
 */
export function parseSentryDsn(rawDsn: string | undefined): ParsedSentryDsn | null {
  if (!rawDsn || !rawDsn.trim()) return null;
  try {
    const parsed = new URL(rawDsn.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const publicKey = parsed.username;
    const projectId = parsed.pathname.replace(/^\/+/, '').split('/')[0];
    if (!publicKey || !projectId) return null;
    const baseOrigin = `${parsed.protocol}//${parsed.host}`;
    return {
      ingestUrl: `${baseOrigin}/api/${projectId}/store/`,
      publicKey,
    };
  } catch {
    return null;
  }
}

/**
 * Strips query parameters / tokens from URLs before logging or external dispatch.
 */
export function sanitizePageUrl(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  try {
    if (rawUrl.startsWith('/')) {
      return rawUrl.split('?')[0].split('#')[0].slice(0, 300);
    }
    const parsed = new URL(rawUrl);
    return `${parsed.origin}${parsed.pathname}`.slice(0, 300);
  } catch {
    return rawUrl.split('?')[0].slice(0, 300);
  }
}

function buildSanitizedReport(
  err: unknown,
  context: ErrorReportContext
): SanitizedErrorReport {
  const errObj =
    err instanceof Error
      ? err
      : typeof err === 'object' && err !== null
        ? (err as { message?: string; name?: string; digest?: string })
        : { message: String(err), name: 'UnknownError' };

  const message = (errObj.message || 'Unexpected application error').slice(0, 300);
  const digest =
    context.digest ||
    (typeof (errObj as { digest?: unknown }).digest === 'string'
      ? (errObj as { digest?: string }).digest
      : undefined);

  const ref = buildErrorRef({ message, digest }, context.source);

  return {
    ref,
    source: context.source,
    name: (errObj.name || 'Error').slice(0, 80),
    message,
    digest,
    url: sanitizePageUrl(context.url),
    timestamp: new Date().toISOString(),
  };
}

function dispatchToSentryIfConfigured(report: SanitizedErrorReport): void {
  const dsn = parseSentryDsn(process.env.NEXT_PUBLIC_SENTRY_DSN);
  if (!dsn) return;

  const payload = {
    event_id: report.ref.replace(/[^A-F0-9]/gi, '').padEnd(32, '0').slice(0, 32).toLowerCase(),
    timestamp: report.timestamp,
    platform: 'javascript',
    level: 'error',
    logger: `framiq.${report.source}`,
    tags: {
      error_ref: report.ref,
      source: report.source,
    },
    extra: {
      digest: report.digest,
      url: report.url,
    },
    exception: {
      values: [
        {
          type: report.name,
          value: report.message,
        },
      ],
    },
  };

  void fetch(dsn.ingestUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${dsn.publicKey}, sentry_client=framiq-adapter/1.0`,
    },
    body: JSON.stringify(payload),
    keepalive: true,
  }).catch(() => {
    // Never let monitoring telemetry crash error boundaries
  });
}

/**
 * Client-side error reporter used by Next.js error boundaries.
 * Returns the short user-facing reference code (ERR-XXXXXX).
 */
export function reportClientError(
  error: Error & { digest?: string },
  context: Omit<ErrorReportContext, 'source'> & { source?: 'global-error' | 'dashboard-error' | 'client' } = {}
): string {
  const report = buildSanitizedReport(error, {
    ...context,
    source: context.source ?? 'client',
  });

  if (process.env.NODE_ENV !== 'production') {
    console.error(`[FRAMIQ ${report.ref}]`, report);
  } else {
    console.error(JSON.stringify({ level: 'error', ...report }));
  }

  dispatchToSentryIfConfigured(report);
  return report.ref;
}

/**
 * Server-side structured error reporter (no sensitive credentials or stacks leaked).
 */
export function reportServerError(
  error: unknown,
  context: Omit<ErrorReportContext, 'source'> = {}
): string {
  const report = buildSanitizedReport(error, {
    ...context,
    source: 'server',
  });
  console.error(JSON.stringify({ level: 'error', ...report }));
  dispatchToSentryIfConfigured(report);
  return report.ref;
}
