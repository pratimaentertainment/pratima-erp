import { NextRequest, NextResponse } from 'next/server';
import {
  resolveStreamGatewaySecret,
  verifyGatewayManifestRequest,
  verifyStreamTicket,
} from '@/lib/storage/stream-ticket';
import {
  loadDriveSelectionGateAndAssets,
  resolveTenantDriveAccessToken,
  sliceDriveBatch,
} from '@/lib/storage/selection-drive-manifest';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

export async function POST(req: NextRequest) {
  try {
    const secret = resolveStreamGatewaySecret(process.env);
    if (!secret) {
      return NextResponse.json(
        { error: 'Stream gateway secret is not configured.' },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

    const rawBody = await req.text();
    const timestampHeader = req.headers.get('x-framiq-timestamp');
    const signatureHeader = req.headers.get('x-framiq-signature');

    if (
      !verifyGatewayManifestRequest(
        rawBody,
        timestampHeader,
        signatureHeader,
        secret,
        Date.now(),
        120
      )
    ) {
      return NextResponse.json(
        { error: 'Unauthorized gateway manifest request.' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    let parsedBody: { ticket?: unknown };
    try {
      parsedBody = JSON.parse(rawBody || '{}');
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON request body.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const ticket = typeof parsedBody.ticket === 'string' ? parsedBody.ticket.trim() : '';
    const ticketCheck = verifyStreamTicket(ticket, secret, Date.now());
    if (!ticketCheck.valid) {
      return NextResponse.json(
        { error: ticketCheck.error },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const payload = ticketCheck.payload;

    // Ticket already proves PIN authorization at mint time; re-enforce live DB flags, tenant match, & payment gate.
    const gate = await loadDriveSelectionGateAndAssets({
      selectionId: payload.selectionId,
      expectedTenantId: payload.tenantId,
      skipPinCheck: true,
    });

    if (!gate.ok || !gate.board) {
      return NextResponse.json(
        { error: gate.error || 'Download is not authorized.' },
        { status: gate.status || 403, headers: NO_STORE_HEADERS }
      );
    }

    if (gate.driveFiles.length === 0) {
      return NextResponse.json(
        { error: 'No Google Drive files available in this gallery.' },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    if (payload.mode === 'single') {
      const target = gate.driveFiles.find((f) => f.id === payload.itemId);
      if (!target) {
        return NextResponse.json(
          { error: 'Requested Google Drive file was not found in this gallery.' },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }

      const accessToken = await resolveTenantDriveAccessToken(
        gate.board.tenantId,
        target.integrationId
      );
      if (!accessToken) {
        return NextResponse.json(
          { error: 'Tenant Google Drive connection is missing or inactive.' },
          { status: 422, headers: NO_STORE_HEADERS }
        );
      }

      return NextResponse.json(
        {
          kind: 'single',
          selectionId: gate.board.id,
          accessToken,
          files: [
            {
              id: target.id,
              driveFileId: target.driveFileId,
              fileName: target.fileName,
              zipPath: target.zipPath,
            },
          ],
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    const sliced = sliceDriveBatch(
      gate.driveFiles,
      gate.board.title,
      payload.part,
      payload.batchSize || 50
    );

    if (!sliced || sliced.files.length === 0) {
      return NextResponse.json(
        { error: 'Requested download batch part does not contain any Google Drive files.' },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const preferredIntegrationId = sliced.files.find((f) => f.integrationId)?.integrationId || null;
    const accessToken = await resolveTenantDriveAccessToken(
      gate.board.tenantId,
      preferredIntegrationId
    );
    if (!accessToken) {
      return NextResponse.json(
        { error: 'Tenant Google Drive connection is missing or inactive.' },
        { status: 422, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        kind: 'zip',
        selectionId: gate.board.id,
        zipFilename: sliced.zipFilename,
        partNumber: sliced.partNumber,
        totalParts: sliced.totalParts,
        accessToken,
        files: sliced.files.map((f) => ({
          id: f.id,
          driveFileId: f.driveFileId,
          fileName: f.fileName,
          zipPath: f.zipPath,
        })),
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error: unknown) {
    console.error('[STREAM_MANIFEST_ROUTE_ERROR]', (error as Error)?.message || 'Internal error');
    return NextResponse.json(
      { error: 'Failed to prepare stream download manifest.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
