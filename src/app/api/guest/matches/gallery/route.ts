import { NextRequest, NextResponse } from 'next/server';
import { buildGuestMatchGalleryPayload } from '@/services/ai/face-search-media.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
};

export async function GET(req: NextRequest) {
  try {
    const rawToken = req.nextUrl.searchParams.get('token');
    const res = await buildGuestMatchGalleryPayload(rawToken);
    if (!res.ok) {
      return NextResponse.json(
        { success: false, error: res.error },
        { status: res.status, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(res.data, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error('[/api/guest/matches/gallery] Error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to load guest matched gallery.' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
