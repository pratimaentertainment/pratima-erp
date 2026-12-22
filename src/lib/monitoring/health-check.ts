export interface HealthCheckResult {
  httpStatus: 200 | 503;
  body: {
    status: 'ok' | 'error';
    database: 'ok' | 'unavailable';
    timestamp: string;
  };
}

const DEFAULT_DB_TIMEOUT_MS = 4000;

/**
 * Verifies database reachability within a strict timeout without exposing
 * internal stack traces, SQL details, or environment secrets.
 */
export async function checkDatabaseHealth(
  probe: () => Promise<unknown>,
  timeoutMs: number = DEFAULT_DB_TIMEOUT_MS
): Promise<HealthCheckResult> {
  const timestamp = new Date().toISOString();
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error('HEALTH_DB_TIMEOUT'));
      }, timeoutMs);
    });

    await Promise.race([probe(), timeoutPromise]);

    return {
      httpStatus: 200,
      body: {
        status: 'ok',
        database: 'ok',
        timestamp,
      },
    };
  } catch {
    return {
      httpStatus: 503,
      body: {
        status: 'error',
        database: 'unavailable',
        timestamp,
      },
    };
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}
