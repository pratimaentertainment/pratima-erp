import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { checkDatabaseHealth } from '@/lib/monitoring/health-check';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, max-age=0',
};

export async function GET() {
  const result = await checkDatabaseHealth(() => prisma.$queryRaw`SELECT 1`);
  return NextResponse.json(result.body, {
    status: result.httpStatus,
    headers: NO_STORE_HEADERS,
  });
}

export async function HEAD() {
  const result = await checkDatabaseHealth(() => prisma.$queryRaw`SELECT 1`);
  return new NextResponse(null, {
    status: result.httpStatus,
    headers: NO_STORE_HEADERS,
  });
}
