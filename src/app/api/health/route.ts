import { NextResponse } from 'next/server';
import {
  checkDatabaseHealth,
  resolveHealthMode,
  runLightHealthCheck,
} from '@/lib/monitoring/health-check';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, max-age=0',
};

async function evaluateHealth(request: Request) {
  const modeParam = new URL(request.url).searchParams.get('mode');
  const mode = resolveHealthMode(modeParam);

  if (mode === 'light') {
    return runLightHealthCheck();
  }

  // Dynamically import Prisma only in full DB mode so ?mode=light never initializes Prisma or wakes Neon
  const { prisma } = await import('@/lib/prisma');
  return checkDatabaseHealth(() => prisma.$queryRaw`SELECT 1`);
}

export async function GET(request: Request) {
  const result = await evaluateHealth(request);
  return NextResponse.json(result.body, {
    status: result.httpStatus,
    headers: NO_STORE_HEADERS,
  });
}

export async function HEAD(request: Request) {
  const result = await evaluateHealth(request);
  return new NextResponse(null, {
    status: result.httpStatus,
    headers: NO_STORE_HEADERS,
  });
}
