export interface MaintenanceConfig {
  isFullMode: boolean;
  notice: string | null;
  eta: string | null;
  fingerprint: string;
}

function computeNoticeFingerprint(notice: string | null, eta: string | null): string {
  const input = `${notice ?? ''}|${eta ?? ''}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Zero-DB, env-driven maintenance notice & gate configuration.
 * Note: Changing these variables on Vercel requires a Redeploy to take effect.
 */
export function getMaintenanceConfig(
  env: Record<string, string | undefined> = process.env
): MaintenanceConfig {
  const isFullMode = env.MAINTENANCE_MODE?.trim().toLowerCase() === 'true';
  const notice = env.MAINTENANCE_NOTICE?.trim() || null;
  const eta = env.MAINTENANCE_ETA?.trim() || null;

  return {
    isFullMode,
    notice,
    eta,
    fingerprint: computeNoticeFingerprint(notice, eta),
  };
}

export function shouldShowFullMaintenanceScreen(
  config: MaintenanceConfig,
  options: {
    isSuperAdmin: boolean;
    pathname: string;
  }
): boolean {
  if (!config.isFullMode) return false;
  if (options.isSuperAdmin) return false;
  const cleanPath = options.pathname.trim();
  if (cleanPath === '/support' || cleanPath.startsWith('/support/')) {
    return false;
  }
  return true;
}
