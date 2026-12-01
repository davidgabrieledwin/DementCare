import { NextRequest, NextResponse } from 'next/server';
import { getState, nowIso } from '@/lib/demencare/store';
import { ensureScheduler } from '@/lib/demencare/engine';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Wi-Fi fallback for the Mosaico IDEA: returns the current screen.
// GET /api/demencare/device/poll?since=<v> -> { v, screen, listening, changed }
export async function GET(request: NextRequest) {
  ensureScheduler();
  const s = getState();
  s.deviceLastSeen = nowIso();
  const since = Number(new URL(request.url).searchParams.get('since') ?? 0);
  return NextResponse.json(
    { v: s.screenVersion, screen: s.screen, listening: s.listening, changed: s.screenVersion > since },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
