import crypto from 'crypto';
import http, { IncomingMessage, ServerResponse } from 'http';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import archiver from 'archiver';

export interface StreamTicketPayload {
  v: 1;
  selectionId: string;
  tenantId: string;
  mode: 'single' | 'zip';
  itemId?: string;
  part?: number;
  batchSize?: number;
  iat: number;
  exp: number;
  jti: string;
}

export interface ManifestFileEntry {
  id: string;
  driveFileId: string;
  fileName: string;
  zipPath: string;
}

export interface StreamManifestResponse {
  kind: 'single' | 'zip';
  selectionId: string;
  zipFilename?: string;
  partNumber?: number;
  totalParts?: number;
  accessToken: string;
  files: ManifestFileEntry[];
}

export interface GatewayConfig {
  port: number;
  secret: string;
  appUrl: string;
  allowedOrigins: Set<string>;
  zipConcurrency: number;
}

const MIN_SECRET_LENGTH = 32;

export function isValidGatewaySecret(secret: string | undefined | null): secret is string {
  return typeof secret === 'string' && secret.trim().length >= MIN_SECRET_LENGTH;
}

export function verifyStreamTicket(
  token: string,
  secret: string,
  nowMs: number = Date.now()
): { valid: true; payload: StreamTicketPayload } | { valid: false; error: string } {
  if (!isValidGatewaySecret(secret)) {
    return { valid: false, error: 'Invalid gateway secret.' };
  }
  if (!token || !token.includes('.')) {
    return { valid: false, error: 'Malformed stream ticket.' };
  }

  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, error: 'Invalid stream ticket structure.' };
  }

  const [bodyB64, sigB64] = parts;
  const expectedSigB64 = crypto
    .createHmac('sha256', secret.trim())
    .update(bodyB64, 'utf8')
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSigB64, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false, error: 'Invalid stream ticket signature.' };
  }

  let parsed: any;
  try {
    parsed = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8'));
  } catch {
    return { valid: false, error: 'Invalid stream ticket JSON.' };
  }

  if (
    !parsed ||
    parsed.v !== 1 ||
    typeof parsed.selectionId !== 'string' ||
    !parsed.selectionId ||
    typeof parsed.tenantId !== 'string' ||
    !parsed.tenantId ||
    (parsed.mode !== 'single' && parsed.mode !== 'zip') ||
    typeof parsed.iat !== 'number' ||
    typeof parsed.exp !== 'number' ||
    typeof parsed.jti !== 'string'
  ) {
    return { valid: false, error: 'Incomplete stream ticket payload.' };
  }

  if (parsed.mode === 'single' && (typeof parsed.itemId !== 'string' || !parsed.itemId)) {
    return { valid: false, error: 'Single-mode ticket missing itemId.' };
  }

  if (parsed.exp < Math.floor(nowMs / 1000)) {
    return { valid: false, error: 'Stream ticket expired.' };
  }

  return { valid: true, payload: parsed as StreamTicketPayload };
}

export function signGatewayManifestRequest(
  bodyString: string,
  timestampSec: number,
  secret: string
): string {
  return crypto
    .createHmac('sha256', secret.trim())
    .update(`${timestampSec}.${bodyString}`, 'utf8')
    .digest('hex');
}

function sanitizeHeaderFilename(name: string, fallback = 'download.bin'): string {
  const clean = (name || fallback)
    .replace(/[\x00-\x1f\x7f"\\]/g, '_')
    .trim();
  return clean || fallback;
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: Record<string, unknown>,
  corsOrigin?: string | null
) {
  if (res.headersSent) return;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };
  if (corsOrigin) {
    headers['Access-Control-Allow-Origin'] = corsOrigin;
    headers['Vary'] = 'Origin';
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

function resolveCorsOrigin(req: IncomingMessage, allowedOrigins: Set<string>): string | null {
  const origin = req.headers.origin;
  if (!origin) return null;
  if (allowedOrigins.has(origin)) return origin;
  return null;
}

async function fetchManifestFromControlPlane(
  appUrl: string,
  secret: string,
  ticket: string,
  signal: AbortSignal
): Promise<{ ok: true; manifest: StreamManifestResponse } | { ok: false; status: number; error: string }> {
  const bodyString = JSON.stringify({ ticket });
  const timestampSec = Math.floor(Date.now() / 1000);
  const signature = signGatewayManifestRequest(bodyString, timestampSec, secret);

  const response = await fetch(`${appUrl}/api/internal/stream-manifest`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-framiq-timestamp': String(timestampSec),
      'x-framiq-signature': signature,
    },
    body: bodyString,
    signal,
  });

  if (!response.ok) {
    let errorMsg = `Manifest request rejected (${response.status}).`;
    try {
      const errJson = (await response.json()) as { error?: string };
      if (errJson?.error) errorMsg = errJson.error;
    } catch {
      // ignore non-json
    }
    return { ok: false, status: response.status, error: errorMsg };
  }

  const manifest = (await response.json()) as StreamManifestResponse;
  if (!manifest || !manifest.accessToken || !Array.isArray(manifest.files) || manifest.files.length === 0) {
    return { ok: false, status: 502, error: 'Control plane returned an empty stream manifest.' };
  }

  return { ok: true, manifest };
}

async function openGoogleDriveMediaStream(
  driveFileId: string,
  accessToken: string,
  signal: AbortSignal
): Promise<Response> {
  const driveUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
    driveFileId
  )}?alt=media&supportsAllDrives=true`;

  return fetch(driveUrl, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    signal,
  });
}

async function handleSingleStream(
  config: GatewayConfig,
  ticket: string,
  req: IncomingMessage,
  res: ServerResponse,
  corsOrigin: string | null
) {
  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableFinished) {
      controller.abort();
    }
  };
  req.on('close', onClose);
  res.on('close', onClose);

  try {
    const manifestRes = await fetchManifestFromControlPlane(
      config.appUrl,
      config.secret,
      ticket,
      controller.signal
    );
    if (!manifestRes.ok) {
      sendJson(res, manifestRes.status, { error: manifestRes.error }, corsOrigin);
      return;
    }

    let currentManifest = manifestRes.manifest;
    const entry = currentManifest.files[0];
    let driveRes = await openGoogleDriveMediaStream(
      entry.driveFileId,
      currentManifest.accessToken,
      controller.signal
    );

    // Single 401 retry before headers are committed to client
    if (driveRes.status === 401 && !res.headersSent) {
      await driveRes.body?.cancel().catch(() => {});
      const refreshManifest = await fetchManifestFromControlPlane(
        config.appUrl,
        config.secret,
        ticket,
        controller.signal
      );
      if (!refreshManifest.ok) {
        sendJson(res, refreshManifest.status, { error: refreshManifest.error }, corsOrigin);
        return;
      }
      currentManifest = refreshManifest.manifest;
      driveRes = await openGoogleDriveMediaStream(
        currentManifest.files[0].driveFileId,
        currentManifest.accessToken,
        controller.signal
      );
    }

    if (!driveRes.ok || !driveRes.body) {
      await driveRes.body?.cancel().catch(() => {});
      sendJson(
        res,
        driveRes.status === 404 ? 404 : 502,
        { error: `Upstream storage rejected media stream (${driveRes.status}).` },
        corsOrigin
      );
      return;
    }

    const safeName = sanitizeHeaderFilename(entry.fileName, 'photo.jpg');
    const headers: Record<string, string> = {
      'Content-Type': driveRes.headers.get('content-type') || 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(
        safeName
      )}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    };
    const contentLength = driveRes.headers.get('content-length');
    if (contentLength) {
      headers['Content-Length'] = contentLength;
    }
    if (corsOrigin) {
      headers['Access-Control-Allow-Origin'] = corsOrigin;
      headers['Vary'] = 'Origin';
    }

    res.writeHead(200, headers);
    const nodeStream = Readable.fromWeb(driveRes.body as any);
    await pipeline(nodeStream, res);
  } catch (err: any) {
    if (controller.signal.aborted) {
      return;
    }
    console.error('[GATEWAY_SINGLE_STREAM_ERROR]', err?.message || 'stream error');
    if (!res.headersSent) {
      sendJson(res, 502, { error: 'Stream interrupted.' }, corsOrigin);
    } else {
      res.destroy();
    }
  } finally {
    req.off('close', onClose);
    res.off('close', onClose);
  }
}

async function handleZipStream(
  config: GatewayConfig,
  ticket: string,
  req: IncomingMessage,
  res: ServerResponse,
  corsOrigin: string | null
) {
  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableFinished) {
      controller.abort();
    }
  };
  req.on('close', onClose);
  res.on('close', onClose);

  try {
    const manifestRes = await fetchManifestFromControlPlane(
      config.appUrl,
      config.secret,
      ticket,
      controller.signal
    );
    if (!manifestRes.ok) {
      sendJson(res, manifestRes.status, { error: manifestRes.error }, corsOrigin);
      return;
    }

    let manifest = manifestRes.manifest;
    const files = manifest.files;
    const firstFile = files[0];

    // Probe/open first file BEFORE sending HTTP 200 ZIP headers so a stale token can retry cleanly.
    let firstDriveRes = await openGoogleDriveMediaStream(
      firstFile.driveFileId,
      manifest.accessToken,
      controller.signal
    );

    if (firstDriveRes.status === 401 && !res.headersSent) {
      await firstDriveRes.body?.cancel().catch(() => {});
      const refreshed = await fetchManifestFromControlPlane(
        config.appUrl,
        config.secret,
        ticket,
        controller.signal
      );
      if (!refreshed.ok) {
        sendJson(res, refreshed.status, { error: refreshed.error }, corsOrigin);
        return;
      }
      manifest = refreshed.manifest;
      firstDriveRes = await openGoogleDriveMediaStream(
        manifest.files[0].driveFileId,
        manifest.accessToken,
        controller.signal
      );
    }

    if (!firstDriveRes.ok || !firstDriveRes.body) {
      await firstDriveRes.body?.cancel().catch(() => {});
      sendJson(
        res,
        firstDriveRes.status === 404 ? 404 : 502,
        { error: `Failed to access Google Drive files (${firstDriveRes.status}).` },
        corsOrigin
      );
      return;
    }

    const zipName = sanitizeHeaderFilename(manifest.zipFilename || 'gallery.zip', 'gallery.zip');
    const headers: Record<string, string> = {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${zipName}"; filename*=UTF-8''${encodeURIComponent(
        zipName
      )}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    };
    if (corsOrigin) {
      headers['Access-Control-Allow-Origin'] = corsOrigin;
      headers['Vary'] = 'Origin';
    }

    res.writeHead(200, headers);

    // Store mode (level: 0) avoids wasting CPU recompressing JPEGs/MP4s and enables low-RAM streaming.
    const archive = archiver('zip', { zlib: { level: 0 } });
    archive.on('error', (archErr) => {
      console.error('[GATEWAY_ARCHIVER_ERROR]', archErr?.message || 'archiver error');
      controller.abort();
      if (!res.destroyed) res.destroy(archErr);
    });

    const pipePromise = pipeline(archive, res);

    // Append already-opened first file
    archive.append(Readable.fromWeb(firstDriveRes.body as any), {
      name: manifest.files[0].zipPath || manifest.files[0].fileName,
    });

    // Fetch remaining files using bounded semaphore concurrency
    const remaining = manifest.files.slice(1);
    let activeCount = 0;
    const waitQueue: Array<() => void> = [];

    const acquireSlot = async () => {
      if (activeCount < config.zipConcurrency) {
        activeCount++;
        return;
      }
      await new Promise<void>((resolve) => waitQueue.push(resolve));
      activeCount++;
    };

    const releaseSlot = () => {
      activeCount = Math.max(0, activeCount - 1);
      const next = waitQueue.shift();
      if (next) next();
    };

    // Launch bounded prefetches while appending sequentially in order to avoid holding all open sockets
    const openedPromises = remaining.map(async (file) => {
      await acquireSlot();
      try {
        if (controller.signal.aborted) return null;
        const resp = await openGoogleDriveMediaStream(
          file.driveFileId,
          manifest.accessToken,
          controller.signal
        );
        if (!resp.ok || !resp.body) {
          await resp.body?.cancel().catch(() => {});
          console.error('[GATEWAY_ZIP_ENTRY_FAILED]', file.driveFileId, resp.status);
          return null;
        }
        return { file, resp };
      } catch (fetchErr: any) {
        if (!controller.signal.aborted) {
          console.error('[GATEWAY_ZIP_ENTRY_ERROR]', file.driveFileId, fetchErr?.message || 'error');
        }
        return null;
      } finally {
        releaseSlot();
      }
    });

    for (const p of openedPromises) {
      if (controller.signal.aborted) break;
      const item = await p;
      if (!item || controller.signal.aborted) continue;
      archive.append(Readable.fromWeb(item.resp.body as any), {
        name: item.file.zipPath || item.file.fileName,
      });
    }

    if (!controller.signal.aborted) {
      await archive.finalize();
      await pipePromise;
    } else {
      archive.abort();
    }
  } catch (err: any) {
    if (controller.signal.aborted) {
      return;
    }
    console.error('[GATEWAY_ZIP_STREAM_ERROR]', err?.message || 'zip stream error');
    if (!res.headersSent) {
      sendJson(res, 502, { error: 'ZIP stream failed.' }, corsOrigin);
    } else if (!res.destroyed) {
      res.destroy();
    }
  } finally {
    req.off('close', onClose);
    res.off('close', onClose);
  }
}

export function createGatewayServer(config: GatewayConfig) {
  return http.createServer(async (req, res) => {
    const corsOrigin = resolveCorsOrigin(req, config.allowedOrigins);

    if (req.method === 'OPTIONS') {
      const headers: Record<string, string> = {
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '600',
      };
      if (corsOrigin) {
        headers['Access-Control-Allow-Origin'] = corsOrigin;
        headers['Vary'] = 'Origin';
      }
      res.writeHead(204, headers);
      res.end();
      return;
    }

    const parsedUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = parsedUrl.pathname;

    if (pathname === '/healthz') {
      sendJson(
        res,
        200,
        { status: 'ok', service: 'framiq-stream-gateway' },
        corsOrigin
      );
      return;
    }

    if (req.method !== 'GET' || (pathname !== '/v1/file' && pathname !== '/v1/zip')) {
      sendJson(res, 404, { error: 'Not found.' }, corsOrigin);
      return;
    }

    // Never log req.url or raw query strings containing ?ticket=
    const ticket = parsedUrl.searchParams.get('ticket') || '';
    const verified = verifyStreamTicket(ticket, config.secret, Date.now());
    if (!verified.valid) {
      sendJson(res, 401, { error: verified.error }, corsOrigin);
      return;
    }

    if (pathname === '/v1/file') {
      if (verified.payload.mode !== 'single') {
        sendJson(res, 400, { error: 'Ticket mode mismatch for /v1/file.' }, corsOrigin);
        return;
      }
      await handleSingleStream(config, ticket, req, res, corsOrigin);
      return;
    }

    if (verified.payload.mode !== 'zip') {
      sendJson(res, 400, { error: 'Ticket mode mismatch for /v1/zip.' }, corsOrigin);
      return;
    }
    await handleZipStream(config, ticket, req, res, corsOrigin);
  });
}

function loadConfigFromEnv(): GatewayConfig {
  const secret = (process.env.STREAM_GATEWAY_SECRET || '').trim();
  if (!isValidGatewaySecret(secret)) {
    throw new Error('STREAM_GATEWAY_SECRET env var must be set and at least 32 characters.');
  }

  const appUrlRaw = (process.env.FRAMIQ_APP_URL || '').trim().replace(/\/+$/, '');
  if (!appUrlRaw) {
    throw new Error('FRAMIQ_APP_URL env var is required.');
  }

  const port = Math.max(1, Number(process.env.PORT || 8080) || 8080);
  const zipConcurrency = Math.max(
    1,
    Math.min(8, Number(process.env.ZIP_FETCH_CONCURRENCY || 4) || 4)
  );

  const allowedOrigins = new Set<string>();
  try {
    allowedOrigins.add(new URL(appUrlRaw).origin);
  } catch {
    throw new Error('FRAMIQ_APP_URL must be a valid HTTP(S) URL.');
  }

  for (const extra of (process.env.ALLOWED_ORIGINS || '').split(',')) {
    const trimmed = extra.trim();
    if (trimmed) {
      try {
        allowedOrigins.add(new URL(trimmed).origin);
      } catch {
        // ignore invalid origin
      }
    }
  }

  return {
    port,
    secret,
    appUrl: appUrlRaw,
    allowedOrigins,
    zipConcurrency,
  };
}

if (require.main === module) {
  const config = loadConfigFromEnv();
  const server = createGatewayServer(config);
  server.listen(config.port, () => {
    console.log(`[framiq-stream-gateway] listening on port ${config.port}`);
  });
}
