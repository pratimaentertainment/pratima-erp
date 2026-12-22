export type HealthProbeMode = 'light' | 'full';

export interface LightHealthCheckResult {
  httpStatus: 200;
  body: {
    status: 'ok';
    mode: 'light';
    database: 'skipped';
    timestamp: string;
  };
}

export interface FullHealthCheckResult {
  httpStatus: 200 | 503;
  body:
    | {
        status: 'ok';
        mode: 'full';
        database: 'ok';
        latencyMs: number;
        attempts: number;
        timestamp: string;
      }
    | {
        status: 'error';
        mode: 'full';
        database: 'unavailable';
        attempts: number;
        timestamp: string;
      };
}

export type HealthCheckResult = LightHealthCheckResult | FullHealthCheckResult;

export interface DatabaseHealthOptions {
  attemptTimeoutsMs?: [number, number];
  retryDelayMs?: number;
}

const DEFAULT_ATTEMPT_TIMEOUTS_MS: [number, number] = [8000, 6000];
const DEFAULT_RETRY_DELAY_MS = 500;

export function resolveHealthMode(rawMode: string | null | undefined): HealthProbeMode {
  return rawMode?.trim().toLowerCase() === 'light' ? 'light' : 'full';
}

/**
 * DB-free liveness check for free-tier uptime monitors so Neon scale-to-zero
 * stays asleep and compute hours are preserved.
 */
export function runLightHealthCheck(): LightHealthCheckResult {
  return {
    httpStatus: 200,
    body: {
      status: 'ok',
      mode: 'light',
      database: 'skipped',
      timestamp: new Date().toISOString(),
    },
  };
}

/**
 * Identifies transient Neon cold-start / network timeouts vs non-transient
 * configuration, auth, or quota failures.
 */
export function isTransientDbError(error: unknown): boolean {
  const errObj =
    typeof error === 'object' && error !== null
      ? (error as { name?: unknown; code?: unknown; message?: unknown })
      : { message: String(error) };

  const code = typeof errObj.code === 'string' ? errObj.code.toUpperCase() : '';
  const msg = typeof errObj.message === 'string' ? errObj.message.toLowerCase() : '';

  // Clearly non-transient auth / credential / permission / env errors
  if (
    code === 'P1000' ||
    code === '28P01' ||
    code === '28000' ||
    msg.includes('password authentication failed') ||
    msg.includes('authentication failed') ||
    msg.includes('permission denied') ||
    msg.includes('invalid environment variables') ||
    msg.includes('quota exceeded') ||
    msg.includes('compute time quota')
  ) {
    return false;
  }

  return (
    code === 'P1001' ||
    code === 'P1002' ||
    code === 'P1017' ||
    code === 'ECONNRESET' ||
    code === 'ECONNREFUSED' ||
    code === 'ETIMEDOUT' ||
    code === 'EAI_AGAIN' ||
    msg.includes('health_db_timeout') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('econnreset') ||
    msg.includes('econnrefused') ||
    msg.includes('connection') ||
    msg.includes('terminat') ||
    msg.includes('socket') ||
    msg.includes('fetch failed')
  );
}

function sanitizeSafeErrorDetails(error: unknown): {
  name: string;
  code?: string;
  message: string;
} {
  const errObj =
    error instanceof Error
      ? error
      : typeof error === 'object' && error !== null
        ? (error as { name?: unknown; code?: unknown; message?: unknown })
        : { message: String(error) };

  const name = typeof errObj.name === 'string' && errObj.name ? errObj.name.slice(0, 60) : 'Error';
  const code =
    typeof (errObj as { code?: unknown }).code === 'string'
      ? (errObj as { code: string }).code.slice(0, 32)
      : undefined;

  const rawMsg =
    typeof errObj.message === 'string' && errObj.message
      ? errObj.message
      : 'Database readiness probe failed';

  const sanitizedMsg = rawMsg
    .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '[redacted-db-url]')
    .replace(/password=[^\s;&]+/gi, 'password=[redacted]')
    .replace(/[\r\n\t]+/g, ' ')
    .slice(0, 120);

  return { name, code, message: sanitizedMsg };
}

async function runProbeWithTimeout(
  probe: () => Promise<unknown>,
  timeoutMs: number
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error('HEALTH_DB_TIMEOUT'));
      }, timeoutMs);
    });
    await Promise.race([probe(), timeoutPromise]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Cold-start-safe DB readiness probe:
 * Attempt 1 uses 8000ms timeout; on transient timeout/connection error waits 500ms
 * and performs 1 retry with 6000ms timeout (~14.5s worst-case total).
 */
export async function checkDatabaseHealth(
  probe: () => Promise<unknown>,
  options: DatabaseHealthOptions = {}
): Promise<FullHealthCheckResult> {
  const [firstTimeout, secondTimeout] = options.attemptTimeoutsMs ?? DEFAULT_ATTEMPT_TIMEOUTS_MS;
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
  const startedAt = Date.now();

  let attempts = 0;
  let lastError: unknown;

  const timeouts = [firstTimeout, secondTimeout];

  for (let i = 0; i < timeouts.length; i += 1) {
    attempts = i + 1;
    try {
      await runProbeWithTimeout(probe, timeouts[i]);
      return {
        httpStatus: 200,
        body: {
          status: 'ok',
          mode: 'full',
          database: 'ok',
          latencyMs: Math.max(0, Date.now() - startedAt),
          attempts,
          timestamp: new Date().toISOString(),
        },
      };
    } catch (err: unknown) {
      lastError = err;
      const transient = isTransientDbError(err);
      if (!transient || i === timeouts.length - 1) {
        const safe = sanitizeSafeErrorDetails(err);
        console.error(
          JSON.stringify({
            level: 'error',
            event: 'health_check_failed',
            mode: 'full',
            attempts,
            transient,
            name: safe.name,
            code: safe.code,
            message: safe.message,
          })
        );
        break;
      }

      if (retryDelayMs > 0) {
        await delay(retryDelayMs);
      }
    }
  }

  // Fallback safe log if loop exited unexpectedly
  if (!lastError) {
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'health_check_failed',
        mode: 'full',
        attempts,
        transient: false,
        name: 'UnknownError',
        message: 'Database readiness probe failed',
      })
    );
  }

  return {
    httpStatus: 503,
    body: {
      status: 'error',
      mode: 'full',
      database: 'unavailable',
      attempts,
      timestamp: new Date().toISOString(),
    },
  };
}
