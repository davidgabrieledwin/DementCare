import { NextRequest, NextResponse } from 'next/server';
import { ensureScheduler, handleDeviceEvent } from '@/lib/demencare/engine';
import type { DeviceEvent } from '@/lib/demencare/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

// Device -> backend events: {t:'touch'|'card'|'presence'|'hello'|'pong', ...}
// Sent by the browser serial bridge or directly by the IDEA over Wi-Fi.
export async function POST(request: NextRequest) {
  ensureScheduler();
  const body = (await request.json().catch(() => null)) as DeviceEvent | null;
  if (!body || typeof body !== 'object' || !('t' in body)) {
    return NextResponse.json({ error: 'expected a device event with field t' }, { status: 400 });
  }
  const result = await handleDeviceEvent(body);
  return NextResponse.json(result);
}
