import { NextResponse } from 'next/server';
import { checkDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

export function GET() {
  if (!checkDb()) {
    return NextResponse.json({ status: 'unavailable' }, { status: 503 });
  }
  return NextResponse.json({ status: 'ok' });
}
