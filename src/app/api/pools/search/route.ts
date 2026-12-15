import { NextRequest, NextResponse } from 'next/server';
import { searchSolanaPools } from '@/lib/coingecko/client';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const query = searchParams.get('q') ?? '';
  const envelope = await searchSolanaPools(query);
  return NextResponse.json({
    data: envelope.data.slice(0, 15),
    meta: envelope.meta,
  });
}
