import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { getFaceSearchProvider } from '@/lib/ai/face-search-provider';
import {
  canAttemptGuestFaceSearch,
  dedupeBestFaceMatches,
  parseDataUrlToBuffer,
} from '@/lib/ai/face-search-utils';
import {
  authenticateGuestByMatchToken,
  resolveSelectionCollectionForGuestLead,
} from '@/services/ai/face-search-media.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

const searchRequestSchema = z.object({
  matchToken: z.string().trim().min(16, 'Invalid gallery token').max(256),
  selfieDataUrl: z.string().max(6_500_000).optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.json().catch(() => null);
    const parsed = searchRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          code: 'INVALID_REQUEST',
          error: parsed.error.issues[0]?.message || 'Invalid search request.',
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const authRes = await authenticateGuestByMatchToken(parsed.data.matchToken);
    if (!authRes.ok) {
      return NextResponse.json(
        { success: false, code: 'UNAUTHORIZED', error: authRes.error },
        { status: authRes.status, headers: NO_STORE_HEADERS }
      );
    }
    const { lead } = authRes;

    const provider = getFaceSearchProvider();
    if (!provider.isConfigured()) {
      return NextResponse.json(
        {
          success: false,
          code: 'NOT_CONFIGURED',
          error:
            'Automatic face lookup is not configured on this server yet. The studio will share your photos directly.',
        },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

    const selection = await resolveSelectionCollectionForGuestLead({
      tenantId: lead.tenantId,
      selectionId: lead.selectionId,
      bookingId: lead.bookingId,
    });

    if (
      !selection ||
      !selection.faceSearchCollection ||
      selection.faceSearchCollection.status !== 'READY' ||
      selection.faceSearchCollection.deletedAt
    ) {
      return NextResponse.json(
        {
          success: false,
          code: 'INDEXING_PENDING',
          error:
            'Your event photos are still being indexed by the studio. Please check back in a little while.',
        },
        { status: 409, headers: NO_STORE_HEADERS }
      );
    }

    const rateCheck = canAttemptGuestFaceSearch({
      lastAttemptAt: lead.lastMatchAttemptAt,
      windowStart: lead.matchAttemptWindowStart,
      attemptCount: lead.matchAttemptCount,
      maxAttemptsPerWindow: 5,
      windowMs: 3_600_000,
    });

    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          code: 'RATE_LIMITED',
          retryAfterSeconds: rateCheck.retryAfterSeconds,
          error: `You have reached the hourly lookup limit. Please try again in ${Math.ceil(
            rateCheck.retryAfterSeconds / 60
          )} minute(s).`,
        },
        {
          status: 429,
          headers: {
            ...NO_STORE_HEADERS,
            'Retry-After': String(rateCheck.retryAfterSeconds),
          },
        }
      );
    }

    // Prefer in-memory request selfie (zero DB persistence); fall back to legacy stored selfie if omitted
    const candidateSelfieDataUrl =
      typeof parsed.data.selfieDataUrl === 'string' && parsed.data.selfieDataUrl.trim().length > 0
        ? parsed.data.selfieDataUrl
        : lead.selfieImageUrl;

    if (!candidateSelfieDataUrl) {
      return NextResponse.json(
        {
          success: false,
          code: 'SELFIE_REQUIRED',
          error: 'Please upload or take a quick selfie first to match your event photos.',
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const decodedSelfie = parseDataUrlToBuffer(candidateSelfieDataUrl);
    if (!decodedSelfie.ok) {
      return NextResponse.json(
        {
          success: false,
          code: 'INVALID_SELFIE',
          error:
            decodedSelfie.reason ||
            'Please upload a clear JPEG or PNG selfie under 4.5 MB to match your photos.',
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    // Persist DB rate-limit state prior to calling external provider
    await prisma.guestLead.update({
      where: { id: lead.id },
      data: {
        lastMatchAttemptAt: new Date(),
        matchAttemptCount: rateCheck.nextAttemptCount,
        matchAttemptWindowStart: rateCheck.nextWindowStart,
      },
    });

    const collection = selection.faceSearchCollection;
    const searchRes = await provider.searchFacesByImage({
      collectionId: collection.collectionId,
      imageBytes: decodedSelfie.buffer,
      threshold: 85,
      maxFaces: 250,
    });

    if (!searchRes.ok) {
      const status =
        searchRes.status === 'COLLECTION_NOT_FOUND'
          ? 409
          : searchRes.status === 'INVALID_IMAGE'
          ? 400
          : 502;
      return NextResponse.json(
        {
          success: false,
          code: searchRes.status,
          error: searchRes.error || 'Face search service failed. Please try again shortly.',
        },
        { status, headers: NO_STORE_HEADERS }
      );
    }

    const matchedProviderFaceIds = searchRes.matches.map((m) => m.providerFaceId);
    const indexedRows =
      matchedProviderFaceIds.length > 0
        ? await prisma.indexedFace.findMany({
            where: {
              collectionRowId: collection.id,
              tenantId: lead.tenantId,
              selectionId: selection.id,
              providerFaceId: { in: matchedProviderFaceIds },
            },
            select: {
              photoId: true,
              photoSource: true,
              providerFaceId: true,
            },
          })
        : [];

    const similarityByFaceId = new Map(
      searchRes.matches.map((m) => [m.providerFaceId, m.similarity])
    );

    const deduped = dedupeBestFaceMatches(
      indexedRows.map((row) => ({
        photoId: row.photoId,
        photoSource: row.photoSource,
        providerFaceId: row.providerFaceId,
        similarity: similarityByFaceId.get(row.providerFaceId) ?? 0,
      })),
      85
    );

    const matchedTotal = await prisma.$transaction(async (tx) => {
      for (const item of deduped) {
        await tx.guestPhotoMatch.upsert({
          where: {
            guestLeadId_selectionId_photoId: {
              guestLeadId: lead.id,
              selectionId: selection.id,
              photoId: item.photoId,
            },
          },
          create: {
            tenantId: lead.tenantId,
            guestLeadId: lead.id,
            selectionId: selection.id,
            eventBookingId: selection.eventBookingId || lead.bookingId,
            photoId: item.photoId,
            photoSource: item.photoSource,
            similarity: item.similarity,
            providerFaceId: item.providerFaceId,
          },
          update: {
            similarity: item.similarity,
            providerFaceId: item.providerFaceId,
            matchedAt: new Date(),
          },
        });
      }

      const distinctCount = await tx.guestPhotoMatch.count({
        where: {
          tenantId: lead.tenantId,
          guestLeadId: lead.id,
        },
      });

      await tx.guestLead.update({
        where: { id: lead.id },
        data: {
          selectionId: lead.selectionId || selection.id,
          isMatched: distinctCount > 0,
          matchedPhotosCount: distinctCount,
        },
      });

      return distinctCount;
    });

    return NextResponse.json(
      {
        success: true,
        selectionId: selection.id,
        newlyMatchedCount: deduped.length,
        matchedCount: matchedTotal,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error('[/api/guest/matches/search] Error:', error);
    return NextResponse.json(
      { success: false, code: 'INTERNAL_ERROR', error: 'Unable to run guest face search.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
