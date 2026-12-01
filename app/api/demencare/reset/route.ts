import { NextResponse } from 'next/server';
import { resetState } from '@/lib/demencare/store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Demo helper: restore the fictional seed data (keeps no history).
export async function POST() {
  resetState();
  return NextResponse.json({ ok: true });
}
